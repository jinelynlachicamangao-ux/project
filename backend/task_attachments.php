<?php
session_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

require_once __DIR__ . '/task_attachment_storage.php';

const MAX_FILE_SIZE = 5242880;
const MAX_FILES_PER_UPLOAD = 5;
const MAX_ATTACHMENTS_PER_TASK = 20;

function respond($status, $data) {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function accessibleTask(PDO $pdo, $taskId, $userId) {
    $stmt = $pdo->prepare(
        'SELECT t.task_id, p.project_id, p.owner_id
         FROM tasks t
         JOIN projects p ON p.project_id = t.project_id
         WHERE t.task_id = ?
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
    $stmt->execute([$taskId, $userId, $userId]);
    return $stmt->fetch(PDO::FETCH_ASSOC);
}

function requestSize($value) {
    $value = trim((string) $value);
    if ($value === '') {
        return 0;
    }

    $unit = strtolower(substr($value, -1));
    $number = (float) $value;
    if ($unit === 'g') {
        $number *= 1024;
    }
    if ($unit === 'g' || $unit === 'm') {
        $number *= 1024;
    }
    if ($unit === 'g' || $unit === 'm' || $unit === 'k') {
        $number *= 1024;
    }

    return (int) $number;
}

if (empty($_SESSION['user_id'])) {
    respond(401, ['message' => 'Please log in to continue']);
}

$userId = (int) $_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET' && $method !== 'POST') {
    respond(405, ['message' => 'Method not allowed']);
}

$pdo = null;
$storedFiles = [];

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
        if (isset($_GET['download']) || isset($_GET['view'])) {
            $attachmentId = filter_var(
                $_GET['download'] ?? $_GET['view'],
                FILTER_VALIDATE_INT
            );
            if (!$attachmentId || $attachmentId < 1) {
                respond(400, ['message' => 'Invalid attachment']);
            }

            $stmt = $pdo->prepare(
                'SELECT a.original_name, a.stored_name, a.mime_type, a.file_size,
                        t.task_id
                 FROM task_attachments a
                 JOIN tasks t ON t.task_id = a.task_id
                 JOIN projects p ON p.project_id = t.project_id
                 WHERE a.attachment_id = ?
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
            $stmt->execute([$attachmentId, $userId, $userId]);
            $attachment = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$attachment) {
                respond(404, ['message' => 'Attachment not found']);
            }

            $path = taskAttachmentPath($attachment['stored_name']);
            if (!$path || !is_file($path) || !is_readable($path)) {
                error_log('Task attachment file is missing or unreadable: ' . (string) $path);
                respond(404, ['message' => 'Attachment file is unavailable']);
            }

            $isPreview = isset($_GET['view']);
            $previewTypes = [
                'application/pdf',
                'image/gif',
                'image/jpeg',
                'image/png',
                'image/webp'
            ];
            if ($isPreview && !in_array($attachment['mime_type'], $previewTypes, true)) {
                respond(415, ['message' => 'Preview is not available for this file']);
            }

            $filename = str_replace(["\r", "\n", '"', '\\'], '_', $attachment['original_name']);
            $fallbackName = preg_replace('/[^A-Za-z0-9._ -]/', '_', $filename);
            if ($fallbackName === '') {
                $fallbackName = 'attachment';
            }

            header('Content-Type: ' . ($isPreview ? $attachment['mime_type'] : 'application/octet-stream'));
            header('Content-Length: ' . (int) $attachment['file_size']);
            header(
                'Content-Disposition: ' .
                ($isPreview ? 'inline' : 'attachment') .
                '; filename="' . $fallbackName . '"; filename*=UTF-8\'\'' . rawurlencode($filename)
            );
            header('X-Content-Type-Options: nosniff');
            readfile($path);
            exit;
        }

        $taskId = filter_var($_GET['task_id'] ?? null, FILTER_VALIDATE_INT);
        if (!$taskId || $taskId < 1) {
            respond(400, ['message' => 'A valid task is required']);
        }
        if (!accessibleTask($pdo, $taskId, $userId)) {
            respond(404, ['message' => 'Task not found']);
        }

        $stmt = $pdo->prepare(
            'SELECT a.attachment_id, a.original_name, a.mime_type, a.file_size,
                    a.created_at, a.uploaded_by,
                    CASE
                        WHEN TRIM(u.first_name) = TRIM(u.last_name)
                            THEN TRIM(u.first_name)
                        ELSE CONCAT_WS(
                            \' \',
                            NULLIF(TRIM(u.first_name), \'\'),
                            NULLIF(TRIM(u.last_name), \'\')
                        )
                    END AS uploader_name,
                    CASE WHEN a.uploaded_by = ? OR p.owner_id = ? THEN 1 ELSE 0 END AS can_delete
             FROM task_attachments a
             JOIN users u ON u.user_id = a.uploaded_by
             JOIN tasks t ON t.task_id = a.task_id
             JOIN projects p ON p.project_id = t.project_id
             WHERE a.task_id = ?
             ORDER BY a.created_at, a.attachment_id'
        );
        $stmt->execute([$userId, $userId, $taskId]);
        respond(200, ['attachments' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
    }

    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') === 0) {
        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input) || ($input['action'] ?? '') !== 'delete') {
            respond(400, ['message' => 'Unsupported attachment action']);
        }

        $attachmentId = filter_var($input['attachment_id'] ?? null, FILTER_VALIDATE_INT);
        if (!$attachmentId || $attachmentId < 1) {
            respond(400, ['message' => 'A valid attachment is required']);
        }

        $stmt = $pdo->prepare(
            'SELECT a.stored_name, p.owner_id, a.uploaded_by
             FROM task_attachments a
             JOIN tasks t ON t.task_id = a.task_id
             JOIN projects p ON p.project_id = t.project_id
             WHERE a.attachment_id = ?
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
        $stmt->execute([$attachmentId, $userId, $userId]);
        $attachment = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$attachment) {
            respond(404, ['message' => 'Attachment not found']);
        }
        if ((int) $attachment['uploaded_by'] !== $userId &&
            (int) $attachment['owner_id'] !== $userId) {
            respond(403, ['message' => 'Only the uploader or project admin can delete this file']);
        }

        $deleteStmt = $pdo->prepare(
            'DELETE FROM task_attachments WHERE attachment_id = ?'
        );
        $deleteStmt->execute([$attachmentId]);
        removeTaskAttachmentFiles([$attachment['stored_name']]);
        respond(200, ['message' => 'Attachment deleted']);
    }

    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/form-data') !== 0) {
        respond(415, ['message' => 'Upload files using a multipart form']);
    }
    if (empty($_FILES['files'])) {
        $requestBytes = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        $postLimit = requestSize(ini_get('post_max_size'));
        if ($requestBytes > 0 && $postLimit > 0 && $requestBytes > $postLimit) {
            respond(413, ['message' => 'The upload exceeds the server request-size limit']);
        }
        respond(400, ['message' => 'Choose at least one file to upload']);
    }

    $taskId = filter_var($_POST['task_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$taskId || $taskId < 1) {
        respond(400, ['message' => 'A valid task is required']);
    }
    $task = accessibleTask($pdo, $taskId, $userId);
    if (!$task) {
        respond(404, ['message' => 'Task not found']);
    }

    $files = $_FILES['files'];
    if (!is_array($files['name'] ?? null)) {
        $files = [
            'name' => [$files['name']],
            'type' => [$files['type']],
            'tmp_name' => [$files['tmp_name']],
            'error' => [$files['error']],
            'size' => [$files['size']]
        ];
    }

    $fileCount = count($files['name']);
    if ($fileCount < 1 || $fileCount > MAX_FILES_PER_UPLOAD) {
        respond(400, ['message' => 'Upload between 1 and 5 files at a time']);
    }

    $allowedTypes = [
        'pdf' => ['application/pdf'],
        'png' => ['image/png'],
        'jpg' => ['image/jpeg'],
        'jpeg' => ['image/jpeg'],
        'gif' => ['image/gif'],
        'webp' => ['image/webp'],
        'txt' => ['text/plain'],
        'csv' => ['text/plain', 'text/csv', 'application/csv'],
        'doc' => ['application/msword', 'application/x-ole-storage'],
        'docx' => [
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/zip'
        ],
        'xls' => ['application/vnd.ms-excel', 'application/x-ole-storage'],
        'xlsx' => [
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/zip'
        ],
        'ppt' => ['application/vnd.ms-powerpoint', 'application/x-ole-storage'],
        'pptx' => [
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'application/zip'
        ]
    ];

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $validatedFiles = [];
    for ($index = 0; $index < $fileCount; $index++) {
        $error = (int) ($files['error'][$index] ?? UPLOAD_ERR_NO_FILE);
        if ($error !== UPLOAD_ERR_OK) {
            $status = $error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE
                ? 413
                : 400;
            respond($status, ['message' => 'One of the selected files could not be uploaded']);
        }

        $size = (int) ($files['size'][$index] ?? 0);
        $tmpName = $files['tmp_name'][$index] ?? '';
        $originalName = basename(str_replace('\\', '/', (string) ($files['name'][$index] ?? '')));
        $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
        if (
            $size < 1 ||
            $size > MAX_FILE_SIZE ||
            !isset($allowedTypes[$extension]) ||
            !is_uploaded_file($tmpName)
        ) {
            respond(400, ['message' => 'Use supported files up to 5 MB each']);
        }

        $mimeType = $finfo->file($tmpName);
        if (!in_array($mimeType, $allowedTypes[$extension], true)) {
            respond(400, ['message' => 'A selected file does not match its file type']);
        }

        $originalName = preg_replace('/[\x00-\x1F\x7F]/', '', $originalName);
        if ($originalName === '' || strlen($originalName) > 255) {
            respond(400, ['message' => 'A file name is empty or too long']);
        }

        $validatedFiles[] = [
            'tmp_name' => $tmpName,
            'original_name' => $originalName,
            'extension' => $extension,
            'mime_type' => $mimeType,
            'file_size' => $size
        ];
    }

    $pdo->beginTransaction();
    $lockTaskStmt = $pdo->prepare(
        'SELECT task_id FROM tasks WHERE task_id = ? FOR UPDATE'
    );
    $lockTaskStmt->execute([$taskId]);
    if (!$lockTaskStmt->fetchColumn()) {
        $pdo->rollBack();
        respond(404, ['message' => 'Task not found']);
    }

    $countStmt = $pdo->prepare(
        'SELECT COUNT(*) FROM task_attachments WHERE task_id = ?'
    );
    $countStmt->execute([$taskId]);
    if ((int) $countStmt->fetchColumn() + $fileCount > MAX_ATTACHMENTS_PER_TASK) {
        $pdo->rollBack();
        respond(400, ['message' => 'A task can have up to 20 attachments']);
    }

    $directory = taskAttachmentDirectory();
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        $pdo->rollBack();
        error_log('Could not create task attachment storage directory: ' . $directory);
        respond(500, ['message' => 'File storage is unavailable']);
    }

    foreach ($validatedFiles as $file) {
        try {
            $storedName = bin2hex(random_bytes(16)) . '.' . $file['extension'];
        } catch (Exception $e) {
            $pdo->rollBack();
            removeTaskAttachmentFiles($storedFiles);
            error_log($e->getMessage());
            respond(500, ['message' => 'Could not create secure file storage names']);
        }
        $destination = $directory . DIRECTORY_SEPARATOR . $storedName;
        if (!move_uploaded_file($file['tmp_name'], $destination)) {
            $pdo->rollBack();
            removeTaskAttachmentFiles($storedFiles);
            respond(500, ['message' => 'Could not save an uploaded file']);
        }

        $storedFiles[] = $storedName;
        $insertStmt = $pdo->prepare(
            'INSERT INTO task_attachments
                (task_id, uploaded_by, original_name, stored_name, mime_type, file_size)
             VALUES (?, ?, ?, ?, ?, ?)'
        );
        $insertStmt->execute([
            $taskId,
            $userId,
            $file['original_name'],
            $storedName,
            $file['mime_type'],
            $file['file_size']
        ]);
    }
    $pdo->commit();

    respond(201, ['message' => 'Files uploaded', 'count' => count($storedFiles)]);
} catch (PDOException $e) {
    if ($pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    removeTaskAttachmentFiles($storedFiles);
    error_log($e->getMessage());
    respond(500, ['message' => 'Could not process task attachments']);
}
