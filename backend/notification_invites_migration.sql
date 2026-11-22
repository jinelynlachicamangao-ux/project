ALTER TABLE `notifications`
    ADD COLUMN `type` VARCHAR(50) NOT NULL DEFAULT 'general' AFTER `message`,
    ADD COLUMN `entity_id` INT UNSIGNED DEFAULT NULL AFTER `type`,
    ADD KEY `notifications_user_type_entity` (`user_id`, `type`, `entity_id`);
