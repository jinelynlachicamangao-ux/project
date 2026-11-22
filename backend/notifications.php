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
        'SELECT user_id, email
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
        $repairInvitationsStmt = $pdo->prepare(
            'INSERT INTO notifications
                (user_id, message, type, entity_id, is_read, created_at)
             SELECT pm.user_id, CONCAT(\'You are invited to join "\', p.project_name, \'"\'),
                    \'project_invite\', p.project_id, 0, CURRENT_TIMESTAMP
             FROM project_members pm
             JOIN projects p ON p.project_id = pm.project_id
             WHERE pm.user_id = ?
               AND pm.status = \'invited\'
               AND p.status = \'active\'
               AND NOT EXISTS (
                   SELECT 1
                   FROM notifications existing
                   WHERE existing.user_id = pm.user_id
                     AND existing.type = \'project_invite\'
                     AND existing.entity_id = pm.project_id
               )'
        );
        $repairInvitationsStmt->execute([$userId]);

        $stmt = $pdo->prepare(
            'SELECT n.notification_id AS id, n.message, n.type, n.entity_id,
                    n.is_read, n.created_at, p.project_name,
                    CONCAT_WS(\' \', inviter.first_name, inviter.last_name) AS inviter_name,
                    CASE WHEN n.type = \'project_invite\'
                               AND pm.status = \'invited\'
                         THEN 1 ELSE 0 END AS can_respond
             FROM notifications n
             LEFT JOIN projects p
               ON n.type = \'project_invite\' AND p.project_id = n.entity_id
             LEFT JOIN users inviter ON inviter.user_id = p.owner_id
             LEFT JOIN project_members pm
               ON pm.project_id = p.project_id AND pm.user_id = n.user_id
             WHERE n.user_id = ?
             ORDER BY n.created_at DESC, n.notification_id DESC'
        );
        $stmt->execute([$userId]);
        respond(200, [
            'account_email' => $currentUser['email'],
            'notifications' => $stmt->fetchAll(PDO::FETCH_ASSOC)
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

    if ($action === 'mark_all_read') {
        $stmt = $pdo->prepare(
            'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0'
        );
        $stmt->execute([$userId]);
        respond(200, ['message' => 'Notifications marked as read']);
    }

    $notificationId = filter_var(
        $input['notification_id'] ?? null,
        FILTER_VALIDATE_INT
    );
    if (!$notificationId) {
        respond(400, ['message' => 'A valid notification is required']);
    }

    if ($action === 'mark_read') {
        $stmt = $pdo->prepare(
            'UPDATE notifications
             SET is_read = 1
             WHERE notification_id = ? AND user_id = ?'
        );
        $stmt->execute([$notificationId, $userId]);
        if ($stmt->rowCount() === 0) {
            $existsStmt = $pdo->prepare(
                'SELECT notification_id
                 FROM notifications
                 WHERE notification_id = ? AND user_id = ?
                 LIMIT 1'
            );
            $existsStmt->execute([$notificationId, $userId]);
            if (!$existsStmt->fetchColumn()) {
                respond(404, ['message' => 'Notification not found']);
            }
        }
        respond(200, ['message' => 'Notification marked as read']);
    }

    if ($action === 'accept_invitation' || $action === 'decline_invitation') {
        $pdo->beginTransaction();
        $notificationStmt = $pdo->prepare(
            'SELECT n.entity_id, p.project_name
             FROM notifications n
             JOIN projects p ON p.project_id = n.entity_id
             WHERE n.notification_id = ?
               AND n.user_id = ?
               AND n.type = \'project_invite\'
               AND p.status = \'active\'
             LIMIT 1
             FOR UPDATE'
        );
        $notificationStmt->execute([$notificationId, $userId]);
        $notification = $notificationStmt->fetch(PDO::FETCH_ASSOC);

        if (!$notification) {
            $pdo->rollBack();
            respond(404, ['message' => 'Project invitation notification not found']);
        }

        $projectId = (int) $notification['entity_id'];
        $membershipStmt = $pdo->prepare(
            'SELECT status
             FROM project_members
             WHERE project_id = ? AND user_id = ?
             LIMIT 1
             FOR UPDATE'
        );
        $membershipStmt->execute([$projectId, $userId]);
        if ($membershipStmt->fetchColumn() !== 'invited') {
            $pdo->rollBack();
            respond(404, ['message' => 'This project invitation is no longer pending']);
        }

        if ($action === 'accept_invitation') {
            $updateMembershipStmt = $pdo->prepare(
                'UPDATE project_members
                 SET status = \'active\'
                 WHERE project_id = ? AND user_id = ? AND status = \'invited\''
            );
            $updateMembershipStmt->execute([$projectId, $userId]);
            $activity = 'Accepted the project invitation';
        } else {
            $deleteMembershipStmt = $pdo->prepare(
                'DELETE FROM project_members
                 WHERE project_id = ? AND user_id = ? AND status = \'invited\''
            );
            $deleteMembershipStmt->execute([$projectId, $userId]);
            $activity = 'Declined the project invitation';
        }

        $markReadStmt = $pdo->prepare(
            'UPDATE notifications
             SET is_read = 1
             WHERE notification_id = ? AND user_id = ?'
        );
        $markReadStmt->execute([$notificationId, $userId]);

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, action, description, created_at)
             VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([
            $userId,
            $projectId,
            $action === 'accept_invitation'
                ? 'project_member_joined'
                : 'project_invitation_declined',
            $activity
        ]);

        $pdo->commit();
        respond(200, [
            'message' => $action === 'accept_invitation'
                ? 'Project invitation accepted'
                : 'Project invitation declined'
        ]);
    }

    respond(400, ['message' => 'Unsupported notification action']);
} catch (PDOException $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());
    respond(500, ['message' => 'Could not update notifications']);
}
