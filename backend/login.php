
<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function respond($status, $message) {
    http_response_code($status);
    echo json_encode(['message' => $message]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, 'Method not allowed');
}

$data = json_decode(file_get_contents('php://input'), true);

if (!is_array($data)) {
    respond(400, 'Invalid JSON data');
}

$email = $data['email'] ?? '';
$password = $data['password'] ?? '';

if (
    !is_string($email) ||
    !filter_var(trim($email), FILTER_VALIDATE_EMAIL) ||
    !is_string($password) ||
    $password === ''
) {
    respond(400, 'Enter a valid email and password');
}

$email = trim($email);

try {
    $pdo = require __DIR__ . '/database.php';

    $stmt = $pdo->prepare(
        'SELECT user_id, password_hash, is_active
         FROM users WHERE email = ? LIMIT 1'
    );
    $stmt->execute([$email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || !(bool) $user['is_active']) {
        respond(401, 'Invalid email or password');
    }

    $hash = (string) $user['password_hash'];

    // Support old plain-text passwords and upgrade them.
    $valid = password_verify($password, $hash);

    if (
        !$valid &&
        password_get_info($hash)['algo'] === null &&
        hash_equals($hash, $password)
    ) {
        $hash = password_hash($password, PASSWORD_DEFAULT);

        $update = $pdo->prepare(
            'UPDATE users SET password_hash = ? WHERE user_id = ?'
        );
        $update->execute([$hash, $user['user_id']]);

        $valid = true;
    }

    if (!$valid) {
        respond(401, 'Invalid email or password');
    }

    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['user_id'];

    respond(200, 'Login successful');

} catch (PDOException $e) {
    error_log($e->getMessage());
    respond(500, 'Login service unavailable');
}
