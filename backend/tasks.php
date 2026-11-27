<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function respond($status, $data) {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function taskProjectCondition() {
    return '(p.owner_id = ? OR EXISTS (
        SELECT 1
        FROM project_members pm
        WHERE pm.project_id = p.project_id
          AND pm.user_id = ?
          AND pm.status = \'active\'
    ))';
}

function validDate($value) {
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return false;
    }

    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    return $date && $date->format('Y-m-d') === $value;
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
        'SELECT user_id FROM users WHERE user_id = ? AND is_active = 1 LIMIT 1'
    );
    $userStmt->execute([$userId]);

    if (!$userStmt->fetchColumn()) {
        unset($_SESSION['user_id']);
        respond(401, ['message' => 'Please log in to continue']);
    }

    if ($method === 'GET') {
        $projectId = null;
        if (isset($_GET['project_id'])) {
            $projectId = filter_var($_GET['project_id'], FILTER_VALIDATE_INT);
            if (!$projectId) {
                respond(400, ['message' => 'Invalid project']);
            }
        }

        $projectSql =
            'SELECT p.project_id, p.project_name, p.owner_id,
                    CASE WHEN p.owner_id = ? THEN 1 ELSE 0 END AS can_manage
             FROM projects p
             WHERE p.status = \'active\'
               AND ' . taskProjectCondition();
        $projectParams = [$userId, $userId, $userId];
        if ($projectId) {
            $projectSql .= ' AND p.project_id = ?';
            $projectParams[] = $projectId;
        }
        $projectSql .= ' ORDER BY p.project_name';

        $projectStmt = $pdo->prepare($projectSql);
        $projectStmt->execute($projectParams);
        $projects = $projectStmt->fetchAll(PDO::FETCH_ASSOC);

        if ($projectId && !$projects) {
            respond(404, ['message' => 'Project not found']);
        }

        $members = [];
        $pendingInvitations = [];
        if ($projectId) {
            $memberStmt = $pdo->prepare(
                'SELECT u.user_id, u.first_name, u.last_name, u.email,
                        \'admin\' AS role,
                        CASE WHEN u.user_id = ? THEN 1 ELSE 0 END AS is_current_user
                 FROM users u
                 WHERE u.user_id = ?
                 UNION ALL
                 SELECT u.user_id, u.first_name, u.last_name, u.email,
                        \'member\' AS role,
                        CASE WHEN u.user_id = ? THEN 1 ELSE 0 END AS is_current_user
                 FROM project_members pm
                 JOIN users u ON u.user_id = pm.user_id
                 WHERE pm.project_id = ?
                   AND pm.status = \'active\'
                   AND pm.user_id <> ?
                 ORDER BY first_name, last_name'
            );
            $memberStmt->execute([
                $userId,
                $projects[0]['owner_id'],
                $userId,
                $projectId,
                $projects[0]['owner_id']
            ]);
            $members = $memberStmt->fetchAll(PDO::FETCH_ASSOC);

            if ((int) $projects[0]['can_manage'] === 1) {
                $pendingInvitationsStmt = $pdo->prepare(
                    'SELECT u.user_id, u.first_name, u.last_name, u.email
                     FROM project_members pm
                     JOIN users u ON u.user_id = pm.user_id
                     WHERE pm.project_id = ?
                       AND pm.status = \'invited\'
                       AND u.is_active = 1
                     ORDER BY u.first_name, u.last_name'
                );
                $pendingInvitationsStmt->execute([$projectId]);
                $pendingInvitations = $pendingInvitationsStmt->fetchAll(PDO::FETCH_ASSOC);
            }
        }

        $taskSql =
            'SELECT t.task_id, t.project_id, t.title, t.description, t.status,
                    t.priority, t.due_date, t.assigned_to, t.created_by,
                    p.project_name,
                    CASE
                        WHEN TRIM(assignee.first_name) = TRIM(assignee.last_name)
                            THEN TRIM(assignee.first_name)
                        ELSE CONCAT_WS(
                            \' \',
                            NULLIF(TRIM(assignee.first_name), \'\'),
                            NULLIF(TRIM(assignee.last_name), \'\')
                        )
                    END AS assignee_name,
                    CASE WHEN p.owner_id = ? THEN 1 ELSE 0 END AS can_delete
             FROM tasks t
             JOIN projects p ON p.project_id = t.project_id
             LEFT JOIN users assignee ON assignee.user_id = t.assigned_to
             WHERE p.status = \'active\'
               AND ' . taskProjectCondition();
        $taskParams = [$userId, $userId, $userId];

        if ($projectId) {
            $taskSql .= ' AND p.project_id = ?';
            $taskParams[] = $projectId;
        } else {
            $taskSql .= ' AND t.assigned_to = ?';
            $taskParams[] = $userId;
        }

        $taskSql .= ' ORDER BY t.due_date IS NULL, t.due_date, t.updated_at DESC, t.task_id DESC';
        $taskStmt = $pdo->prepare($taskSql);
        $taskStmt->execute($taskParams);

        respond(200, [
            'projects' => $projects,
            'members' => $members,
            'pending_invitations' => $pendingInvitations,
            'tasks' => $taskStmt->fetchAll(PDO::FETCH_ASSOC)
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
        $projectId = filter_var($input['project_id'] ?? null, FILTER_VALIDATE_INT);
        $title = $input['title'] ?? '';
        $description = $input['description'] ?? '';
        $status = $input['status'] ?? 'todo';
        $dueDate = $input['due_date'] ?? '';
        $assignedTo = filter_var($input['assigned_to'] ?? $userId, FILTER_VALIDATE_INT);

        if (
            !$projectId ||
            !$assignedTo ||
            !is_string($title) ||
            trim($title) === '' ||
            strlen(trim($title)) > 200 ||
            !is_string($description) ||
            !in_array($status, ['todo', 'doing', 'done'], true)
        ) {
            respond(400, ['message' => 'Enter a task title, project, and valid status']);
        }

        $title = trim($title);
        $description = trim($description);
        if (strlen($description) > 65535) {
            respond(400, ['message' => 'Task description is too long']);
        }
        if (!validDate($dueDate)) {
            respond(400, ['message' => 'Enter a valid due date']);
        }

        $projectStmt = $pdo->prepare(
            'SELECT p.project_id, p.owner_id
             FROM projects p
             WHERE p.project_id = ? AND p.status = \'active\'
               AND ' . taskProjectCondition() . '
             LIMIT 1'
        );
        $projectStmt->execute([$projectId, $userId, $userId]);
        $project = $projectStmt->fetch(PDO::FETCH_ASSOC);
        if (!$project) {
            respond(404, ['message' => 'Project not found']);
        }

        $isAdmin = (int) $project['owner_id'] === $userId;
        if (!$isAdmin && $assignedTo !== $userId) {
            respond(403, ['message' => 'Only the project admin can assign tasks to other members']);
        }
        $assigneeStmt = $pdo->prepare(
            'SELECT user_id
             FROM users
             WHERE user_id = ? AND is_active = 1
               AND (
                   user_id = ?
                   OR EXISTS (
                       SELECT 1
                       FROM project_members pm
                       WHERE pm.project_id = ?
                         AND pm.user_id = users.user_id
                         AND pm.status = \'active\'
                   )
               )
             LIMIT 1'
        );
        $assigneeStmt->execute([$assignedTo, $project['owner_id'], $projectId]);
        if (!$assigneeStmt->fetchColumn()) {
            respond(400, ['message' => 'Choose an active member of this project']);
        }

        $pdo->beginTransaction();
        $stmt = $pdo->prepare(
            'INSERT INTO tasks
                (project_id, assigned_to, created_by, title, description,
                 status, priority, due_date, completed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, \'medium\', ?, CASE WHEN ? = \'done\' THEN CURRENT_TIMESTAMP ELSE NULL END, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $stmt->execute([
            $projectId,
            $assignedTo,
            $userId,
            $title,
            $description === '' ? null : $description,
            $status,
            $dueDate === '' ? null : $dueDate,
            $status
        ]);
        $taskId = (int) $pdo->lastInsertId();

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, task_id, action, description, created_at)
             VALUES (?, ?, ?, \'task_created\', ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([$userId, $projectId, $taskId, 'Created task: ' . $title]);

        $pdo->commit();
        respond(201, ['message' => 'Task created', 'task_id' => $taskId]);
    }

    $taskId = filter_var($input['task_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$taskId) {
        respond(400, ['message' => 'A valid task is required']);
    }

    $pdo->beginTransaction();
    $taskStmt = $pdo->prepare(
        'SELECT t.project_id, t.title, t.assigned_to, t.created_by, p.owner_id
         FROM tasks t
         JOIN projects p ON p.project_id = t.project_id
         WHERE t.task_id = ? AND p.status = \'active\'
           AND ' . taskProjectCondition() . '
         LIMIT 1'
    );
    $taskStmt->execute([$taskId, $userId, $userId]);
    $task = $taskStmt->fetch(PDO::FETCH_ASSOC);

    if (!$task) {
        $pdo->rollBack();
        respond(404, ['message' => 'Task not found']);
    }

    if ($action === 'update_status') {
        $status = $input['status'] ?? '';
        if (!in_array($status, ['todo', 'doing', 'done'], true)) {
            $pdo->rollBack();
            respond(400, ['message' => 'Choose a valid task status']);
        }

        $updateStmt = $pdo->prepare(
            'UPDATE tasks
             SET status = ?,
                 completed_at = CASE WHEN ? = \'done\' THEN CURRENT_TIMESTAMP ELSE NULL END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE task_id = ?'
        );
        $updateStmt->execute([$status, $status, $taskId]);

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, task_id, action, description, created_at)
             VALUES (?, ?, ?, \'task_status_updated\', ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([
            $userId,
            $task['project_id'],
            $taskId,
            'Updated task status: ' . $task['title']
        ]);

        $pdo->commit();
        respond(200, ['message' => 'Task status updated']);
    }

    if ($action === 'delete') {
        if ((int) $task['owner_id'] !== $userId) {
            $pdo->rollBack();
            respond(403, ['message' => 'Only the project admin can delete this task']);
        }

        require_once __DIR__ . '/task_attachment_storage.php';
        $attachmentsStmt = $pdo->prepare(
            'SELECT stored_name FROM task_attachments WHERE task_id = ?'
        );
        $attachmentsStmt->execute([$taskId]);
        $storedNames = $attachmentsStmt->fetchAll(PDO::FETCH_COLUMN);

        $activityStmt = $pdo->prepare(
            'INSERT INTO activity_logs
                (user_id, project_id, task_id, action, description, created_at)
             VALUES (?, ?, ?, \'task_deleted\', ?, CURRENT_TIMESTAMP)'
        );
        $activityStmt->execute([
            $userId,
            $task['project_id'],
            $taskId,
            'Deleted task: ' . $task['title']
        ]);

        $deleteStmt = $pdo->prepare('DELETE FROM tasks WHERE task_id = ?');
        $deleteStmt->execute([$taskId]);

        $pdo->commit();
        removeTaskAttachmentFiles($storedNames);
        respond(200, ['message' => 'Task deleted']);
    }

    $pdo->rollBack();
    respond(400, ['message' => 'Unsupported task action']);
} catch (PDOException $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());
    respond(500, ['message' => 'Could not save task changes']);
}
