-- Select the application's database before running this migration.
CREATE TABLE IF NOT EXISTS `task_attachments` (
    `attachment_id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `task_id` INT UNSIGNED NOT NULL,
    `uploaded_by` INT UNSIGNED NOT NULL,
    `original_name` VARCHAR(255) NOT NULL,
    `stored_name` VARCHAR(64) NOT NULL,
    `mime_type` VARCHAR(127) NOT NULL,
    `file_size` INT UNSIGNED NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`attachment_id`),
    KEY `task_attachments_task_created` (`task_id`, `created_at`),
    KEY `task_attachments_uploader` (`uploaded_by`),
    CONSTRAINT `task_attachments_task_fk` FOREIGN KEY (`task_id`)
        REFERENCES `tasks` (`task_id`) ON DELETE CASCADE,
    CONSTRAINT `task_attachments_uploader_fk` FOREIGN KEY (`uploaded_by`)
        REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
