<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function respond($status, $data) {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function isAccessibleProject(PDO $pdo, $projectId, $userId) {
    $stmt = $pdo->prepare(
        'SELECT project_id
         FROM projects p
         WHERE p.project_id = ?
           AND p.status = \'active\'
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
         LIMIT 1'
    );
    $stmt->execute([$projectId, $userId, $userId]);

    return (bool) $stmt->fetchColumn();
}

function accessibleProjectCondition() {
    return '(p.owner_id = ? OR EXISTS (
        SELECT 1
        FROM project_members pm
        WHERE pm.project_id = p.project_id
          AND pm.user_id = ?
          AND pm.status = \'active\'
    ))';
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

    $profileStmt = $pdo->prepare(
        'SELECT first_name, email
         FROM users
         WHERE user_id = ? AND is_active = 1
         LIMIT 1'
    );
    $profileStmt->execute([$userId]);
    $profile = $profileStmt->fetch(PDO::FETCH_ASSOC);

    if (!$profile) {
        unset($_SESSION['user_id']);
        respond(401, ['message' => 'Please log in to continue']);
    }

    if ($method === 'POST') {
        if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
            respond(415, ['message' => 'Content-Type must be application/json']);
        }

        $input = json_decode(file_get_contents('php://input'), true);

        if (!is_array($input)) {
            respond(400, ['message' => 'Invalid JSON data']);
        }

        $action = $input['action'] ?? '';

        if ($action === 'update_task') {
            $taskId = filter_var($input['task_id'] ?? null, FILTER_VALIDATE_INT);
            $status = $input['status'] ?? '';

            if (!$taskId || !in_array($status, ['todo', 'doing', 'done'], true)) {
                respond(400, ['message' => 'A valid task and status are required']);
            }

            $pdo->beginTransaction();
            $taskStmt = $pdo->prepare(
                'SELECT t.project_id, t.title
                 FROM tasks t
                 JOIN projects p ON p.project_id = t.project_id
                 WHERE t.task_id = ?
                   AND t.assigned_to = ?
                   AND ' . accessibleProjectCondition() . '
                 LIMIT 1'
            );
            $taskStmt->execute([$taskId, $userId, $userId, $userId]);
            $task = $taskStmt->fetch(PDO::FETCH_ASSOC);

            if (!$task) {
                $pdo->rollBack();
                respond(404, ['message' => 'Task not found']);
            }

            $updateStmt = $pdo->prepare(
                'UPDATE tasks
                 SET status = ?,
                     completed_at = CASE WHEN ? = \'done\' THEN CURRENT_TIMESTAMP ELSE NULL END,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE task_id = ? AND assigned_to = ?'
            );
            $updateStmt->execute([$status, $status, $taskId, $userId]);

            $description = $status === 'done'
                ? 'Completed task: ' . $task['title']
                : 'Changed task status: ' . $task['title'];
            $activityStmt = $pdo->prepare(
                'INSERT INTO activity_logs
                    (user_id, project_id, task_id, action, description, created_at)
                 VALUES (?, ?, ?, \'task_status_updated\', ?, CURRENT_TIMESTAMP)'
            );
            $activityStmt->execute([
                $userId,
                $task['project_id'],
                $taskId,
                $description
            ]);

            $pdo->commit();
            respond(200, ['message' => 'Task updated']);
        }

        if ($action === 'create_task') {
            $title = $input['title'] ?? '';
            $description = $input['description'] ?? '';
            $projectId = filter_var($input['project_id'] ?? null, FILTER_VALIDATE_INT);
            $dueDate = $input['due_date'] ?? '';

            if (
                !is_string($title) ||
                trim($title) === '' ||
                strlen(trim($title)) > 200 ||
                !is_string($description) ||
                !$projectId
            ) {
                respond(400, ['message' => 'Enter a task title and choose a project']);
            }

            $title = trim($title);
            $description = trim($description);

            if (strlen($description) > 65535) {
                respond(400, ['message' => 'Task description is too long']);
            }

            if (!is_string($dueDate) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $dueDate)) {
                respond(400, ['message' => 'Enter a valid due date']);
            }

            $date = DateTimeImmutable::createFromFormat('!Y-m-d', $dueDate);
            if (!$date || $date->format('Y-m-d') !== $dueDate) {
                respond(400, ['message' => 'Enter a valid due date']);
            }

            if (!isAccessibleProject($pdo, $projectId, $userId)) {
                respond(404, ['message' => 'Project not found']);
            }

            $pdo->beginTransaction();
            $insertStmt = $pdo->prepare(
                'INSERT INTO tasks
                    (project_id, assigned_to, created_by, title, description,
                     status, priority, due_date, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, \'todo\', \'medium\', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
            );
            $insertStmt->execute([
                $projectId,
                $userId,
                $userId,
                $title,
                $description === '' ? null : $description,
                $dueDate === '' ? null : $dueDate
            ]);

            $taskId = (int) $pdo->lastInsertId();
            $activityStmt = $pdo->prepare(
                'INSERT INTO activity_logs
                    (user_id, project_id, task_id, action, description, created_at)
                 VALUES (?, ?, ?, \'task_created\', ?, CURRENT_TIMESTAMP)'
            );
            $activityStmt->execute([
                $userId,
                $projectId,
                $taskId,
                'Created task: ' . $title
            ]);

            $pdo->commit();
            respond(201, ['message' => 'Task created', 'task_id' => $taskId]);
        }

        respond(400, ['message' => 'Unsupported dashboard action']);
    }

    $projectCondition = accessibleProjectCondition();
    $accessibleUserParams = [$userId, $userId];

    $statsStmt = $pdo->prepare(
        'SELECT
            COALESCE(SUM(CASE WHEN LOWER(TRIM(t.status)) IN (\'todo\', \'to do\') THEN 1 ELSE 0 END), 0) AS todo,
            COALESCE(SUM(CASE WHEN LOWER(TRIM(t.status)) IN (\'doing\', \'in progress\', \'in_progress\') THEN 1 ELSE 0 END), 0) AS in_progress,
            COALESCE(SUM(CASE WHEN LOWER(TRIM(t.status)) IN (\'done\', \'complete\', \'completed\') THEN 1 ELSE 0 END), 0) AS completed,
            COALESCE(SUM(CASE
                WHEN t.due_date < CURRENT_DATE
                 AND LOWER(TRIM(t.status)) NOT IN (\'done\', \'complete\', \'completed\')
                THEN 1 ELSE 0
            END), 0) AS overdue
         FROM tasks t
         JOIN projects p ON p.project_id = t.project_id
         WHERE t.assigned_to = ?
           AND ' . $projectCondition
    );
    $statsStmt->execute(array_merge([$userId], $accessibleUserParams));
    $stats = $statsStmt->fetch(PDO::FETCH_ASSOC);

    $tasksStmt = $pdo->prepare(
        'SELECT t.task_id, t.title, t.status, t.due_date, p.project_name
         FROM tasks t
         JOIN projects p ON p.project_id = t.project_id
         WHERE t.assigned_to = ?
           AND LOWER(TRIM(t.status)) NOT IN (\'done\', \'complete\', \'completed\')
           AND ' . $projectCondition . '
         ORDER BY t.due_date IS NULL, t.due_date ASC, t.updated_at DESC
         LIMIT 4'
    );
    $tasksStmt->execute(array_merge([$userId], $accessibleUserParams));
    $tasks = $tasksStmt->fetchAll(PDO::FETCH_ASSOC);

    $deadlinesStmt = $pdo->prepare(
        'SELECT t.task_id, t.title, t.due_date, p.project_name
         FROM tasks t
         JOIN projects p ON p.project_id = t.project_id
         WHERE t.assigned_to = ?
           AND t.due_date >= CURRENT_DATE
           AND LOWER(TRIM(t.status)) NOT IN (\'done\', \'complete\', \'completed\')
           AND ' . $projectCondition . '
         ORDER BY t.due_date ASC
         LIMIT 4'
    );
    $deadlinesStmt->execute(array_merge([$userId], $accessibleUserParams));
    $deadlines = $deadlinesStmt->fetchAll(PDO::FETCH_ASSOC);

    $projectsStmt = $pdo->prepare(
        'SELECT
            p.project_id,
            p.project_name,
            (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.project_id) AS task_count,
            (SELECT COUNT(*)
             FROM tasks t
             WHERE t.project_id = p.project_id
               AND LOWER(TRIM(t.status)) IN (\'done\', \'complete\', \'completed\')
            ) AS completed_count,
            (SELECT COUNT(DISTINCT pm.user_id)
             FROM project_members pm
             WHERE pm.project_id = p.project_id AND pm.status = \'active\'
            ) + CASE WHEN EXISTS (
                SELECT 1
                FROM project_members pm
                WHERE pm.project_id = p.project_id
                  AND pm.user_id = p.owner_id
                  AND pm.status = \'active\'
            ) THEN 0 ELSE 1 END AS member_count
         FROM projects p
         WHERE p.status = \'active\'
           AND ' . $projectCondition . '
         ORDER BY p.updated_at DESC
         LIMIT 4'
    );
    $projectsStmt->execute($accessibleUserParams);
    $projects = $projectsStmt->fetchAll(PDO::FETCH_ASSOC);

    foreach ($projects as &$project) {
        $project['task_count'] = (int) $project['task_count'];
        $project['completed_count'] = (int) $project['completed_count'];
        $project['member_count'] = (int) $project['member_count'];
        $project['progress'] = $project['task_count'] === 0
            ? 0
            : (int) round($project['completed_count'] * 100 / $project['task_count']);
    }
    unset($project);

    $activityStmt = $pdo->prepare(
        'SELECT u.first_name, al.description, al.created_at
         FROM activity_logs al
         JOIN users u ON u.user_id = al.user_id
         JOIN projects p ON p.project_id = al.project_id
         WHERE ' . $projectCondition . '
         ORDER BY al.created_at DESC, al.activity_id DESC
         LIMIT 5'
    );
    $activityStmt->execute($accessibleUserParams);
    $activity = $activityStmt->fetchAll(PDO::FETCH_ASSOC);

    $notificationsStmt = $pdo->prepare(
        'SELECT COUNT(*)
         FROM notifications
         WHERE user_id = ? AND is_read = 0'
    );
    $notificationsStmt->execute([$userId]);

    $personalTasksStmt = $pdo->prepare(
        'SELECT personal_task_id AS task_id, title, description, status, due_date
         FROM personal_tasks
         WHERE user_id = ?
           AND LOWER(TRIM(status)) NOT IN (\'done\', \'complete\', \'completed\')
         ORDER BY due_date IS NULL, due_date, updated_at DESC, personal_task_id DESC
         LIMIT 5'
    );
    $personalTasksStmt->execute([$userId]);

    respond(200, [
        'profile' => [
            'first_name' => trim($profile['first_name']),
            'email' => $profile['email']
        ],
        'stats' => array_map('intval', $stats),
        'tasks' => $tasks,
        'personal_tasks' => $personalTasksStmt->fetchAll(PDO::FETCH_ASSOC),
        'deadlines' => $deadlines,
        'projects' => $projects,
        'activity' => $activity,
        'unread_notifications' => (int) $notificationsStmt->fetchColumn()
    ]);
} catch (PDOException $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());
    respond(500, ['message' => 'Could not load dashboard data']);
}
