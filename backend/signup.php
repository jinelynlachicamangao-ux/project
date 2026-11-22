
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

$firstName = $data['first_name'] ?? '';
$lastName = $data['last_name'] ?? '';
$email = $data['email'] ?? '';
$password = $data['password'] ?? '';
$dateOfBirth = $data['date_of_birth'] ?? '';

if (
    !is_string($firstName) ||
    !is_string($lastName) ||
    !is_string($email) ||
    !is_string($password) ||
    !is_string($dateOfBirth)
) {
    respond(400, 'Please enter valid details. Password must be at least 8 characters.');
}

$firstName = trim($firstName);
$lastName = trim($lastName);
$email = trim($email);

if (
    $firstName === '' ||
    strlen($firstName) > 100 ||
    $lastName === '' ||
    strlen($lastName) > 100 ||
    !filter_var($email, FILTER_VALIDATE_EMAIL) ||
    strlen($email) > 254 ||
    strlen($password) < 8 ||
    strlen($password) > 4096
) {
    respond(400, 'Please enter valid details. Password must be at least 8 characters.');
}

if ($dateOfBirth !== '') {
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateOfBirth)) {
        respond(400, 'Please enter a valid date of birth');
    }

    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $dateOfBirth);
    if (!$date || $date->format('Y-m-d') !== $dateOfBirth) {
        respond(400, 'Please enter a valid date of birth');
    }
}

try {
    $pdo = require __DIR__ . '/database.php';

    // Check for an existing account.
    $stmt = $pdo->prepare(
        'SELECT user_id FROM users WHERE email = ? LIMIT 1'
    );
    $stmt->execute([$email]);

    if ($stmt->fetch(PDO::FETCH_ASSOC)) {
        respond(409, 'This email is already registered');
    }

    // Securely hash the password.
    $passwordHash = password_hash($password, PASSWORD_DEFAULT);

    if ($passwordHash === false) {
        respond(500, 'Could not create account');
    }

    // Insert data using your actual table columns.
    $stmt = $pdo->prepare(
        'INSERT INTO users
        (first_name, last_name, email, password_hash,
         date_of_birth, created_at, updated_at, is_active)
        VALUES (?, ?, ?, ?, ?, NOW(), NOW(), 1)'
    );

    $stmt->execute([
        $firstName,
        $lastName,
        $email,
        $passwordHash,
        $dateOfBirth === '' ? null : $dateOfBirth
    ]);

    session_regenerate_id(true);
    $_SESSION['user_id'] = (int) $pdo->lastInsertId();

    respond(201, 'Account created successfully. You can now log in.');

} catch (PDOException $e) {
    error_log($e->getMessage());

    // SQLSTATE 23000 includes duplicate-key constraint violations.
    if ($e->getCode() === '23000') {
        respond(409, 'This email is already registered');
    }

    respond(500, 'Signup service unavailable');
}
