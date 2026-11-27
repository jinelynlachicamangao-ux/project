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
    respond(401, ['message' => 'Please log in to manage your settings']);
}

try {
    $pdo = require __DIR__ . '/database.php';
    $userId = (int) $_SESSION['user_id'];

    $userStmt = $pdo->prepare(
        'SELECT user_id, first_name, last_name, email, date_of_birth,
                password_hash, is_active
         FROM users
         WHERE user_id = ?
         LIMIT 1'
    );
    $userStmt->execute([$userId]);
    $user = $userStmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || !(bool) $user['is_active']) {
        unset($_SESSION['user_id']);
        respond(401, ['message' => 'Please log in to manage your settings']);
    }

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        respond(200, [
            'profile' => [
                'first_name' => $user['first_name'],
                'last_name' => $user['last_name'],
                'email' => $user['email'],
                'date_of_birth' => $user['date_of_birth']
            ]
        ]);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        respond(405, ['message' => 'Method not allowed']);
    }

    $data = json_decode(file_get_contents('php://input'), true);

    if (!is_array($data) || !isset($data['action']) || !is_string($data['action'])) {
        respond(400, ['message' => 'Invalid settings request']);
    }

    if ($data['action'] === 'save') {
        $firstName = $data['first_name'] ?? null;
        $lastName = $data['last_name'] ?? null;
        $dateOfBirth = $data['date_of_birth'] ?? '';
        $currentPassword = $data['current_password'] ?? '';
        $newPassword = $data['new_password'] ?? '';
        $confirmPassword = $data['confirm_password'] ?? '';

        if (
            !is_string($firstName) ||
            !is_string($lastName) ||
            !is_string($dateOfBirth) ||
            !is_string($currentPassword) ||
            !is_string($newPassword) ||
            !is_string($confirmPassword)
        ) {
            respond(400, ['message' => 'Please enter valid settings']);
        }

        $firstName = trim($firstName);
        $lastName = trim($lastName);

        if ($firstName === '' || strlen($firstName) > 100 || strlen($lastName) > 100) {
            respond(400, ['message' => 'Enter a valid name (up to 100 characters per name)']);
        }

        if ($dateOfBirth !== '') {
            $date = DateTimeImmutable::createFromFormat('!Y-m-d', $dateOfBirth);
            if (
                !$date ||
                $date->format('Y-m-d') !== $dateOfBirth ||
                $date > new DateTimeImmutable('today')
            ) {
                respond(400, ['message' => 'Enter a valid date of birth']);
            }
        }

        $wantsPasswordChange =
            $currentPassword !== '' ||
            $newPassword !== '' ||
            $confirmPassword !== '';

        if ($wantsPasswordChange) {
            if ($currentPassword === '') {
                respond(400, ['message' => 'Enter your current password']);
            }

            if (strlen($newPassword) < 8 || strlen($newPassword) > 4096) {
                respond(400, ['message' => 'New password must be at least 8 characters']);
            }

            if (!hash_equals($newPassword, $confirmPassword)) {
                respond(400, ['message' => 'New passwords do not match']);
            }

            if (!password_verify($currentPassword, (string) $user['password_hash'])) {
                respond(400, ['message' => 'Current password is incorrect']);
            }

            $passwordHash = password_hash($newPassword, PASSWORD_DEFAULT);
            if ($passwordHash === false) {
                respond(500, ['message' => 'Could not update your password']);
            }

            $updateStmt = $pdo->prepare(
                'UPDATE users
                 SET first_name = ?, last_name = ?, date_of_birth = ?,
                     password_hash = ?, updated_at = NOW()
                 WHERE user_id = ? AND is_active = 1'
            );
            $updateStmt->execute([
                $firstName,
                $lastName,
                $dateOfBirth === '' ? null : $dateOfBirth,
                $passwordHash,
                $userId
            ]);
        } else {
            $updateStmt = $pdo->prepare(
                'UPDATE users
                 SET first_name = ?, last_name = ?, date_of_birth = ?, updated_at = NOW()
                 WHERE user_id = ? AND is_active = 1'
            );
            $updateStmt->execute([
                $firstName,
                $lastName,
                $dateOfBirth === '' ? null : $dateOfBirth,
                $userId
            ]);
        }

        respond(200, ['message' => 'Account settings saved']);
    }

    if ($data['action'] === 'delete_account') {
        $password = $data['password'] ?? null;

        if (!is_string($password) || $password === '') {
            respond(400, ['message' => 'Enter your password to delete your account']);
        }

        if (!password_verify($password, (string) $user['password_hash'])) {
            respond(400, ['message' => 'Password is incorrect']);
        }

        $deleteStmt = $pdo->prepare('DELETE FROM users WHERE user_id = ? AND is_active = 1');
        $deleteStmt->execute([$userId]);

        if ($deleteStmt->rowCount() !== 1) {
            respond(409, ['message' => 'The account could not be deleted']);
        }

        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $cookie = session_get_cookie_params();
            setcookie(
                session_name(),
                '',
                time() - 42000,
                $cookie['path'],
                $cookie['domain'],
                $cookie['secure'],
                $cookie['httponly']
            );
        }
        session_destroy();

        respond(200, ['message' => 'Account deleted']);
    }

    respond(400, ['message' => 'Unsupported settings action']);
} catch (PDOException $e) {
    error_log($e->getMessage());
    respond(500, ['message' => 'Could not save your settings']);
}
