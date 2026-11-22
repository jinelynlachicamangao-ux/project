<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function respond($status, $data) {
    http_response_code($status);
    echo json_encode($data);
    exit;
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
        $stmt = $pdo->prepare(
            'SELECT personal_task_id AS task_id, title, description, status, due_date
             FROM personal_tasks
             WHERE user_id = ?
             ORDER BY due_date IS NULL, due_date, updated_at DESC, personal_task_id DESC'
        );
        $stmt->execute([$userId]);
        respond(200, ['tasks' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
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
        $title = $input['title'] ?? '';
        $description = $input['description'] ?? '';
        $status = $input['status'] ?? 'todo';
        $dueDate = $input['due_date'] ?? '';

        if (
            !is_string($title) ||
            trim($title) === '' ||
            strlen(trim($title)) > 200 ||
            !is_string($description) ||
            strlen($description) > 65535 ||
            !in_array($status, ['todo', 'doing', 'done'], true)
        ) {
            respond(400, ['message' => 'Enter a title, description, and valid status']);
        }

        if ($dueDate !== '' && !validDate($dueDate)) {
            respond(400, ['message' => 'Enter a valid due date']);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO personal_tasks
                (user_id, title, description, status, due_date, completed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, CASE WHEN ? = \'done\' THEN CURRENT_TIMESTAMP ELSE NULL END,
                     CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $stmt->execute([
            $userId,
            trim($title),
            trim($description) === '' ? null : trim($description),
            $status,
            $dueDate === '' ? null : $dueDate,
            $status
        ]);

        respond(201, [
            'message' => 'Personal task created',
            'task_id' => (int) $pdo->lastInsertId()
        ]);
    }

    $taskId = filter_var($input['task_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$taskId) {
        respond(400, ['message' => 'A valid personal task is required']);
    }

    $taskStmt = $pdo->prepare(
        'SELECT personal_task_id FROM personal_tasks
         WHERE personal_task_id = ? AND user_id = ? LIMIT 1'
    );
    $taskStmt->execute([$taskId, $userId]);
    if (!$taskStmt->fetchColumn()) {
        respond(404, ['message' => 'Personal task not found']);
    }

    if ($action === 'update_status') {
        $status = $input['status'] ?? '';
        if (!in_array($status, ['todo', 'doing', 'done'], true)) {
            respond(400, ['message' => 'Choose a valid task status']);
        }

        $stmt = $pdo->prepare(
            'UPDATE personal_tasks
             SET status = ?,
                 completed_at = CASE WHEN ? = \'done\' THEN CURRENT_TIMESTAMP ELSE NULL END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE personal_task_id = ? AND user_id = ?'
        );
        $stmt->execute([$status, $status, $taskId, $userId]);
        respond(200, ['message' => 'Personal task updated']);
    }

    if ($action === 'delete') {
        $stmt = $pdo->prepare(
            'DELETE FROM personal_tasks WHERE personal_task_id = ? AND user_id = ?'
        );
        $stmt->execute([$taskId, $userId]);
        respond(200, ['message' => 'Personal task deleted']);
    }

    respond(400, ['message' => 'Unsupported personal task action']);
} catch (PDOException $e) {
    error_log($e->getMessage());
    respond(500, ['message' => 'Could not save personal task changes']);
}
