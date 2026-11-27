<?php

function taskAttachmentDirectory() {
    return __DIR__ . '/private_uploads/task_attachments';
}

function taskAttachmentPath($storedName) {
    if (!is_string($storedName) || !preg_match('/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/D', $storedName)) {
        return null;
    }

    return taskAttachmentDirectory() . DIRECTORY_SEPARATOR . $storedName;
}

function removeTaskAttachmentFiles(array $storedNames) {
    foreach ($storedNames as $storedName) {
        $path = taskAttachmentPath($storedName);
        if ($path && is_file($path) && !unlink($path)) {
            error_log('Could not remove task attachment file: ' . $path);
        }
    }
}
