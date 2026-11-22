<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function respond($status, $data) {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    respond(405, ['message' => 'Method not allowed']);
}

if (empty($_SESSION['user_id'])) {
    respond(401, ['message' => 'Please log in to continue']);
}

try {
    $pdo = require __DIR__ . '/database.php';
    $stmt = $pdo->prepare(
        'SELECT first_name, email
         FROM users
         WHERE user_id = ? AND is_active = 1
         LIMIT 1'
    );
    $stmt->execute([$_SESSION['user_id']]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        unset($_SESSION['user_id']);
        respond(401, ['message' => 'Please log in to continue']);
    }

    respond(200, [
        'first_name' => trim($user['first_name']),
        'email' => $user['email']
    ]);
} catch (PDOException $e) {
    error_log($e->getMessage());
    respond(500, ['message' => 'Could not load your profile']);
}
