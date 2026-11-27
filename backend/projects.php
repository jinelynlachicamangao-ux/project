<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function respond($status, $data) {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if (empty($_SESSION['user_id'])) {
    respond(401, ['message' => 'Please log in to continue']);
}

$userId = (int) $_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET' && $method !== 'POST') {
    respond(405, ['message' => 'Method not allowed']);
}

try {
    $pdo = require __DIR__ . '/database.php';

    $userStmt = $pdo->prepare(
        'SELECT user_id, first_name, last_name
         FROM users
         WHERE user_id = ? AND is_active = 1
         LIMIT 1'
    );
    $userStmt->execute([$userId]);
    $currentUser = $userStmt->fetch(PDO::FETCH_ASSOC);

    if (!$currentUser) {
        unset($_SESSION['user_id']);
        respond(401, ['message' => 'Please log in to continue']);
    }

    if ($method === 'GET') {
        $stmt = $pdo->prepare(
            'SELECT p.project_id, p.project_name, p.description, p.status,
                    p.start_date, p.end_date, p.updated_at,
                    CASE
                        WHEN TRIM(u.first_name) = TRIM(u.last_name)
                            THEN TRIM(u.first_name)
                        ELSE CONCAT_WS(
                            \' \',
                            NULLIF(TRIM(u.first_name), \'\'),
                            NULLIF(TRIM(u.last_name), \'\')
                        )
                    END AS admin_name,
                    CASE WHEN p.owner_id = ? THEN 1 ELSE 0 END AS can_manage
             FROM projects p
             JOIN users u ON u.user_id = p.owner_id
             WHERE p.status = \'active\'
               AND (
                   p.owner_id = ?
                   OR EXISTS (
                       SELECT 1
                       FROM project_members pm
                       WHERE pm.project_id = p.project_id
                         AND pm.user_id = ?
                         AND pm.status = \'active\'
                   )
               )
             ORDER BY p.updated_at DESC, p.project_id DESC'
        );
        $stmt->execute([$userId, $userId, $userId]);
        $invitationsStmt = $pdo->prepare(
            'SELECT p.project_id, p.project_name, p.description,
                    CASE
                        WHEN TRIM(u.first_name) = TRIM(u.last_name)
                            THEN TRIM(u.first_name)
                        ELSE CONCAT_WS(
                            \' \',
                            NULLIF(TRIM(u.first_name), \'\'),
                            NULLIF(TRIM(u.last_name), \'\')
                        )
                    END AS admin_name
             FROM project_members pm
             JOIN projects p ON p.project_id = pm.project_id
             JOIN users u ON u.user_id = p.owner_id
             WHERE pm.user_id = ?
               AND pm.status = \'invited\'
               AND p.status = \'active\'
             ORDER BY p.updated_at DESC, p.project_id DESC'
        );
        $invitationsStmt->execute([$userId]);
        respond(200, [
            'projects' => $stmt->fetchAll(PDO::FETCH_ASSOC),
            'invitations' => $invitationsStmt->fetchAll(PDO::FETCH_ASSOC)
        ]);
    }

    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
        respond(415, ['message' => 'Content-Type must be application/json']);
    }

    $input = json_decode(file_get_contents('php://input'), true);

    if (!is_array($input)) {
        respond(400, ['message' => 'Invalid JSON data']);
    }

    $action = $input['action'] ?? '';

    if ($action === 'create') {
        $name = $input['project_name'] ?? '';

        if (!is_string($name) || trim($name) === '' || strlen(trim($name)) > 150) {
            respond(400, ['message' => 'Enter a project name up to 150 characters']);
        }

        $name = trim($name);
        $description = $input['description'] ?? '';
        if (!is_string($description) || strlen(trim($description)) > 2000) {
            respond(400, ['message' => 'Project details must be 2000 characters or fewer']);
        }
        $description = trim($description);

        $pdo->beginTransaction();
        $stmt = $pdo->prepare(
            'INSERT INTO projects
                (owner_id, project_name, description, status, created_at, updated_at)
             VALUES (?, ?, ?, \'active\', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $stmt->execute([$userId, $name, $description === '' ? null : $description]);
        $projectId = (int) $pdo->lastInsertId();

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, action, description, created_at)
             VALUES (?, ?, \'project_created\', ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([$userId, $projectId, 'Created project: ' . $name]);

        $pdo->commit();
        respond(201, [
            'message' => 'Project created',
            'project' => [
                'project_id' => $projectId,
                'project_name' => $name,
                'description' => $description,
                'admin_name' => trim($currentUser['first_name'] . ' ' . $currentUser['last_name']),
                'can_manage' => 1
            ]
        ]);
    }

    $projectId = filter_var($input['project_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$projectId) {
        respond(400, ['message' => 'A valid project is required']);
    }

    if ($action === 'accept-invitation' || $action === 'decline-invitation') {
        $pdo->beginTransaction();
        $invitationStmt = $pdo->prepare(
            'SELECT p.project_name
             FROM project_members pm
             JOIN projects p ON p.project_id = pm.project_id
             WHERE pm.project_id = ?
               AND pm.user_id = ?
               AND pm.status = \'invited\'
               AND p.status = \'active\'
             LIMIT 1'
        );
        $invitationStmt->execute([$projectId, $userId]);
        $invitation = $invitationStmt->fetch(PDO::FETCH_ASSOC);

        if (!$invitation) {
            $pdo->rollBack();
            respond(404, ['message' => 'Project invitation not found']);
        }

        if ($action === 'accept-invitation') {
            $membershipStmt = $pdo->prepare(
                'UPDATE project_members
                 SET status = \'active\'
                 WHERE project_id = ? AND user_id = ? AND status = \'invited\''
            );
            $membershipStmt->execute([$projectId, $userId]);
        } else {
            $membershipStmt = $pdo->prepare(
                'DELETE FROM project_members
                 WHERE project_id = ? AND user_id = ? AND status = \'invited\''
            );
            $membershipStmt->execute([$projectId, $userId]);
        }

        $readNotificationStmt = $pdo->prepare(
            'UPDATE notifications
             SET is_read = 1
             WHERE user_id = ? AND type = \'project_invite\' AND entity_id = ?'
        );
        $readNotificationStmt->execute([$userId, $projectId]);

        $pdo->commit();
        respond(200, [
            'message' => $action === 'accept-invitation'
                ? 'Project invitation accepted'
                : 'Project invitation declined'
        ]);
    }

    $pdo->beginTransaction();
    $projectStmt = $pdo->prepare(
        'SELECT project_name
         FROM projects
         WHERE project_id = ? AND owner_id = ? AND status = \'active\'
         LIMIT 1'
    );
    $projectStmt->execute([$projectId, $userId]);
    $project = $projectStmt->fetch(PDO::FETCH_ASSOC);

    if (!$project) {
        $pdo->rollBack();
        respond(404, ['message' => 'Project not found or you do not own it']);
    }

    if ($action === 'rename') {
        $name = $input['project_name'] ?? '';
        if (!is_string($name) || trim($name) === '' || strlen(trim($name)) > 150) {
            $pdo->rollBack();
            respond(400, ['message' => 'Enter a project name up to 150 characters']);
        }

        $name = trim($name);
        $updateStmt = $pdo->prepare(
            'UPDATE projects
             SET project_name = ?, updated_at = CURRENT_TIMESTAMP
             WHERE project_id = ? AND owner_id = ?'
        );
        $updateStmt->execute([$name, $projectId, $userId]);

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, action, description, created_at)
             VALUES (?, ?, \'project_renamed\', ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([$userId, $projectId, 'Renamed project to: ' . $name]);

        $pdo->commit();
        respond(200, ['message' => 'Project renamed']);
    }

    if ($action === 'update-details') {
        $description = $input['description'] ?? '';
        if (!is_string($description) || strlen(trim($description)) > 2000) {
            $pdo->rollBack();
            respond(400, ['message' => 'Project details must be 2000 characters or fewer']);
        }

        $description = trim($description);
        $updateStmt = $pdo->prepare(
            'UPDATE projects
             SET description = ?, updated_at = CURRENT_TIMESTAMP
             WHERE project_id = ? AND owner_id = ?'
        );
        $updateStmt->execute([$description === '' ? null : $description, $projectId, $userId]);

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, action, description, created_at)
             VALUES (?, ?, \'project_details_updated\', ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([$userId, $projectId, 'Updated project details']);

        $pdo->commit();
        respond(200, ['message' => 'Project details updated']);
    }

    if ($action === 'invite') {
        $email = $input['email'] ?? '';
        if (!is_string($email) || !filter_var(trim($email), FILTER_VALIDATE_EMAIL)) {
            $pdo->rollBack();
            respond(400, ['message' => 'Enter a valid member email address']);
        }

        $memberStmt = $pdo->prepare(
            'SELECT user_id, first_name, last_name, email
             FROM users
             WHERE email = ? AND is_active = 1
             LIMIT 1'
        );
        $memberStmt->execute([trim($email)]);
        $member = $memberStmt->fetch(PDO::FETCH_ASSOC);
        if (!$member) {
            $pdo->rollBack();
            respond(404, ['message' => 'No active account exists for that email']);
        }
        if ((int) $member['user_id'] === $userId) {
            $pdo->rollBack();
            respond(400, ['message' => 'You are already the project admin']);
        }

        $existingMemberStmt = $pdo->prepare(
            'SELECT status
             FROM project_members
             WHERE project_id = ? AND user_id = ?
             LIMIT 1'
        );
        $existingMemberStmt->execute([$projectId, $member['user_id']]);
        $memberStatus = $existingMemberStmt->fetchColumn();
        if ($memberStatus === 'active') {
            $pdo->rollBack();
            respond(409, ['message' => 'This person is already a project member']);
        }
        $isResend = $memberStatus === 'invited';
        if ($memberStatus !== false && !$isResend) {
            $updateMemberStmt = $pdo->prepare(
                'UPDATE project_members
                 SET status = \'invited\'
                 WHERE project_id = ? AND user_id = ?'
            );
            $updateMemberStmt->execute([$projectId, $member['user_id']]);
        } elseif ($memberStatus === false) {
            $insertMemberStmt = $pdo->prepare(
                'INSERT INTO project_members (project_id, user_id, status)
                 VALUES (?, ?, \'invited\')'
            );
            $insertMemberStmt->execute([$projectId, $member['user_id']]);
        }

        $deleteOldNotificationsStmt = $pdo->prepare(
            'DELETE FROM notifications
             WHERE user_id = ? AND type = \'project_invite\' AND entity_id = ?'
        );
        $deleteOldNotificationsStmt->execute([$member['user_id'], $projectId]);

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, action, description, created_at)
             VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([
            $userId,
            $projectId,
            $isResend ? 'project_member_invitation_resent' : 'project_member_invited',
            ($isResend ? 'Resent invitation to ' : 'Invited ')
                . $member['email'] . ' to join the project'
        ]);

        $notificationStmt = $pdo->prepare(
            'INSERT INTO notifications
                (user_id, message, type, entity_id, is_read, created_at)
             VALUES (?, ?, \'project_invite\', ?, 0, CURRENT_TIMESTAMP)'
        );
        $notificationStmt->execute([
            $member['user_id'],
            'You are invited to join "' . $project['project_name'] . '"',
            $projectId
        ]);

        $pdo->commit();
        respond(201, [
            'message' => $isResend
                ? 'Project invitation sent again'
                : 'Project invitation sent',
            'member' => [
                'user_id' => (int) $member['user_id'],
                'first_name' => $member['first_name'],
                'last_name' => $member['last_name'],
                'email' => $member['email'],
                'role' => 'member',
                'status' => 'invited'
            ]
        ]);
    }

    if ($action === 'delete') {
        require_once __DIR__ . '/task_attachment_storage.php';
        $attachmentsStmt = $pdo->prepare(
            'SELECT a.stored_name
             FROM task_attachments a
             JOIN tasks t ON t.task_id = a.task_id
             WHERE t.project_id = ?'
        );
        $attachmentsStmt->execute([$projectId]);
        $storedNames = $attachmentsStmt->fetchAll(PDO::FETCH_COLUMN);

        $deleteNotificationsStmt = $pdo->prepare(
            'DELETE FROM notifications
             WHERE type = \'project_invite\' AND entity_id = ?'
        );
        $deleteNotificationsStmt->execute([$projectId]);

        $deleteStmt = $pdo->prepare(
            'DELETE FROM projects WHERE project_id = ? AND owner_id = ?'
        );
        $deleteStmt->execute([$projectId, $userId]);
        $pdo->commit();
        removeTaskAttachmentFiles($storedNames);
        respond(200, ['message' => 'Project and its tasks deleted']);
    }

    $pdo->rollBack();
    respond(400, ['message' => 'Unsupported project action']);
} catch (PDOException $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());
    respond(500, ['message' => 'Could not save project changes']);
}
