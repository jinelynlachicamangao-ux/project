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
        'SELECT p.project_id, p.project_name, p.description,
                CONCAT_WS(\' \', u.first_name, u.last_name) AS admin_name,
                COUNT(t.task_id) AS task_count,
                COUNT(CASE
                    WHEN LOWER(TRIM(t.status)) IN (\'done\', \'complete\', \'completed\')
                    THEN t.task_id
                END) AS completed_count,
                COUNT(CASE
                    WHEN LOWER(TRIM(t.status)) IN (\'doing\', \'in progress\', \'in_progress\')
                    THEN t.task_id
                END) AS in_progress_count,
                COUNT(CASE
                    WHEN t.due_date < CURRENT_DATE
                     AND LOWER(TRIM(t.status)) NOT IN (\'done\', \'complete\', \'completed\')
                    THEN t.task_id
                END) AS overdue_count
         FROM projects p
         JOIN users u ON u.user_id = p.owner_id
         LEFT JOIN tasks t ON t.project_id = p.project_id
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
         GROUP BY p.project_id, p.project_name, p.description,
                  u.first_name, u.last_name
         ORDER BY p.updated_at DESC, p.project_id DESC'
    );
    $stmt->execute([$userId, $userId]);
    $projects = $stmt->fetchAll(PDO::FETCH_ASSOC);

    foreach ($projects as &$project) {
        $project['project_id'] = (int) $project['project_id'];
        $project['task_count'] = (int) $project['task_count'];
        $project['completed_count'] = (int) $project['completed_count'];
        $project['in_progress_count'] = (int) $project['in_progress_count'];
        $project['overdue_count'] = (int) $project['overdue_count'];
    }
    unset($project);

    respond(200, ['projects' => $projects]);
} catch (PDOException $e) {
    error_log($e->getMessage());
    respond(500, ['message' => 'Could not load analytics']);
}
