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

    $stmt = $pdo->prepare(
        'SELECT t.task_id, t.title, t.description, t.status, t.due_date,
                p.project_name, \'project\' AS task_type
         FROM tasks t
         JOIN projects p ON p.project_id = t.project_id
         WHERE p.status = \'active\'
           AND t.due_date IS NOT NULL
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
         UNION ALL
         SELECT personal_task_id AS task_id, title, description, status, due_date,
                \'Personal\' AS project_name, \'personal\' AS task_type
         FROM personal_tasks
         WHERE user_id = ? AND due_date IS NOT NULL
         ORDER BY due_date ASC, title ASC'
    );
    $stmt->execute([$userId, $userId, $userId]);

    respond(200, ['tasks' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
} catch (PDOException $e) {
    error_log($e->getMessage());
    respond(500, ['message' => 'Could not load calendar tasks']);
}
