-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `role` ENUM('OWNER', 'MANAGER', 'DOCTOR', 'NURSE', 'RECEPTION') NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `title` VARCHAR(20) NULL,
    `license_number` VARCHAR(50) NULL,
    `username` VARCHAR(50) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `must_change_password` BOOLEAN NOT NULL DEFAULT true,
    `is_practitioner` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `two_step_secret` VARCHAR(255) NULL,
    `two_step_confirmed_at` DATETIME(0) NULL,
    `last_login_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    INDEX `users_role_is_active_idx`(`role`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `doctor_hours` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `weekday` TINYINT UNSIGNED NOT NULL,
    `start_minute` SMALLINT UNSIGNED NOT NULL,
    `end_minute` SMALLINT UNSIGNED NOT NULL,
    `slot_minutes` TINYINT UNSIGNED NOT NULL DEFAULT 15,

    UNIQUE INDEX `doctor_hours_doctor_id_weekday_start_minute_key`(`doctor_id`, `weekday`, `start_minute`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `doctor_absences` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NOT NULL,
    `reason` VARCHAR(255) NULL,

    INDEX `doctor_absences_doctor_id_starts_on_idx`(`doctor_id`, `starts_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `settings` (
    `key` VARCHAR(50) NOT NULL,
    `value` TEXT NOT NULL,
    `updated_at` DATETIME(0) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER UNSIGNED NULL,
    `guardian_id` INTEGER UNSIGNED NULL,
    `actor_name` VARCHAR(150) NOT NULL,
    `action` VARCHAR(30) NOT NULL,
    `subject_type` VARCHAR(40) NULL,
    `subject_id` INTEGER UNSIGNED NULL,
    `old_values` JSON NULL,
    `new_values` JSON NULL,
    `ip` VARCHAR(45) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `audit_logs_subject_type_subject_id_idx`(`subject_type`, `subject_id`),
    INDEX `audit_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guardians` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `full_name` VARCHAR(150) NOT NULL,
    `search_name` VARCHAR(150) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `second_phone` VARCHAR(20) NULL,
    `address` VARCHAR(255) NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `archived_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `guardians_phone_key`(`phone`),
    INDEX `guardians_search_name_idx`(`search_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `children` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `full_name` VARCHAR(150) NOT NULL,
    `search_name` VARCHAR(150) NOT NULL,
    `birth_date` DATE NOT NULL,
    `sex` ENUM('MALE', 'FEMALE') NOT NULL,
    `blood_type` VARCHAR(3) NULL,
    `chronic_conditions` TEXT NULL,
    `current_medicines` TEXT NULL,
    `allergies_reviewed_at` DATETIME(0) NULL,
    `primary_guardian_id` INTEGER UNSIGNED NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `archived_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    INDEX `children_search_name_idx`(`search_name`),
    INDEX `children_birth_date_idx`(`birth_date`),
    UNIQUE INDEX `children_id_primary_guardian_id_key`(`id`, `primary_guardian_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `child_guardians` (
    `child_id` INTEGER UNSIGNED NOT NULL,
    `guardian_id` INTEGER UNSIGNED NOT NULL,
    `relationship` ENUM('MOTHER', 'FATHER', 'GRANDPARENT', 'OTHER') NOT NULL,
    `can_consent` BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY (`child_id`, `guardian_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consents` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `child_id` INTEGER UNSIGNED NOT NULL,
    `guardian_id` INTEGER UNSIGNED NOT NULL,
    `purpose` ENUM('CARE_RECORD', 'REMINDERS') NOT NULL,
    `wording_version` VARCHAR(20) NOT NULL,
    `given_at` DATETIME(0) NOT NULL,
    `withdrawn_at` DATETIME(0) NULL,
    `attachment_id` INTEGER UNSIGNED NULL,
    `recorded_by_id` INTEGER UNSIGNED NULL,

    INDEX `consents_child_id_purpose_withdrawn_at_idx`(`child_id`, `purpose`, `withdrawn_at`),
    UNIQUE INDEX `consents_id_child_id_guardian_id_key`(`id`, `child_id`, `guardian_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attachments` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `child_id` INTEGER UNSIGNED NOT NULL,
    `visit_id` INTEGER UNSIGNED NULL,
    `kind` ENUM('CONSENT', 'LAB', 'SCAN', 'REFERRAL', 'OTHER') NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `path` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `uploaded_by_id` INTEGER UNSIGNED NOT NULL,
    `archived_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `attachments_path_key`(`path`),
    INDEX `attachments_child_id_kind_idx`(`child_id`, `kind`),
    UNIQUE INDEX `attachments_id_child_id_key`(`id`, `child_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `visits` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `child_id` INTEGER UNSIGNED NOT NULL,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `type` ENUM('ROUTINE', 'FOLLOW_UP', 'EMERGENCY', 'VACCINATION') NOT NULL DEFAULT 'ROUTINE',
    `status` ENUM('REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED', 'CANCELLED', 'NO_SHOW') NOT NULL DEFAULT 'SCHEDULED',
    `starts_at` DATETIME(0) NOT NULL,
    `ends_at` DATETIME(0) NOT NULL,
    `fee` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `note` VARCHAR(500) NULL,
    `queue_date` DATE NULL,
    `queue_number` SMALLINT UNSIGNED NULL,
    `checked_in_at` DATETIME(0) NULL,
    `called_at` DATETIME(0) NULL,
    `completed_at` DATETIME(0) NULL,
    `cancelled_at` DATETIME(0) NULL,
    `cancelled_by_id` INTEGER UNSIGNED NULL,
    `cancel_reason` VARCHAR(255) NULL,
    `created_by_id` INTEGER UNSIGNED NULL,
    `requested_by_id` INTEGER UNSIGNED NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    INDEX `visits_doctor_id_starts_at_idx`(`doctor_id`, `starts_at`),
    INDEX `visits_child_id_starts_at_idx`(`child_id`, `starts_at`),
    INDEX `visits_status_starts_at_idx`(`status`, `starts_at`),
    UNIQUE INDEX `visits_id_child_id_key`(`id`, `child_id`),
    UNIQUE INDEX `visits_queue_date_queue_number_key`(`queue_date`, `queue_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `measurements` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `visit_id` INTEGER UNSIGNED NOT NULL,
    `weight_kg` DECIMAL(5, 2) NULL,
    `height_cm` DECIMAL(4, 1) NULL,
    `head_cm` DECIMAL(4, 1) NULL,
    `temperature_c` DECIMAL(3, 1) NULL,
    `taken_by_id` INTEGER UNSIGNED NOT NULL,
    `taken_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,

    UNIQUE INDEX `measurements_visit_id_key`(`visit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `visit_id` INTEGER UNSIGNED NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `method` ENUM('CASH', 'CARD', 'TRANSFER', 'WALLET') NOT NULL,
    `note` VARCHAR(255) NULL,
    `request_key` CHAR(36) NOT NULL,
    `reverses_id` INTEGER UNSIGNED NULL,
    `taken_by_id` INTEGER UNSIGNED NOT NULL,
    `paid_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `payments_request_key_key`(`request_key`),
    UNIQUE INDEX `payments_reverses_id_key`(`reverses_id`),
    INDEX `payments_paid_at_idx`(`paid_at`),
    UNIQUE INDEX `payments_id_visit_id_key`(`id`, `visit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ledger_entries` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `type` ENUM('INCOME', 'EXPENSE') NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `entry_date` DATE NOT NULL,
    `note` VARCHAR(500) NULL,
    `created_by_id` INTEGER UNSIGNED NOT NULL,
    `voided_at` DATETIME(0) NULL,
    `voided_by_id` INTEGER UNSIGNED NULL,
    `void_reason` VARCHAR(255) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `ledger_entries_entry_date_type_idx`(`entry_date`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consultations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `visit_id` INTEGER UNSIGNED NOT NULL,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `symptoms` TEXT NULL,
    `examination` TEXT NULL,
    `plan` TEXT NULL,
    `follow_up_on` DATE NULL,
    `signed_at` DATETIME(0) NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `consultations_visit_id_key`(`visit_id`),
    INDEX `consultations_follow_up_on_idx`(`follow_up_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consultation_addenda` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `consultation_id` INTEGER UNSIGNED NOT NULL,
    `author_id` INTEGER UNSIGNED NOT NULL,
    `note` TEXT NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `diagnoses` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `consultation_id` INTEGER UNSIGNED NOT NULL,
    `position` TINYINT UNSIGNED NOT NULL,
    `label` VARCHAR(255) NOT NULL,
    `icd_code` VARCHAR(12) NULL,

    INDEX `diagnoses_icd_code_idx`(`icd_code`),
    UNIQUE INDEX `diagnoses_consultation_id_position_key`(`consultation_id`, `position`),
    UNIQUE INDEX `diagnoses_consultation_id_label_key`(`consultation_id`, `label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `allergies` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `child_id` INTEGER UNSIGNED NOT NULL,
    `substance` VARCHAR(150) NOT NULL,
    `ingredient_id` INTEGER UNSIGNED NULL,
    `drug_family` VARCHAR(60) NULL,
    `reaction` VARCHAR(255) NULL,
    `severity` ENUM('MILD', 'MODERATE', 'SEVERE', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
    `noted_on` DATE NULL,
    `recorded_by_id` INTEGER UNSIGNED NOT NULL,
    `ended_at` DATETIME(0) NULL,
    `ended_reason` VARCHAR(255) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `allergies_child_id_ended_at_idx`(`child_id`, `ended_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ingredients` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `family` VARCHAR(60) NULL,
    `is_antibiotic` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `ingredients_name_key`(`name`),
    INDEX `ingredients_family_idx`(`family`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `medicines` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `form` ENUM('SYRUP', 'DROPS', 'TABLET', 'SUPPOSITORY', 'INJECTION', 'INHALER', 'CREAM', 'OTHER') NOT NULL,
    `route` ENUM('ORAL', 'RECTAL', 'INJECTION', 'INHALED', 'TOPICAL') NOT NULL,
    `strength_label` VARCHAR(60) NOT NULL,
    `per_amount` DECIMAL(8, 3) NOT NULL DEFAULT 1,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `medicines_name_form_strength_label_key`(`name`, `form`, `strength_label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `medicine_ingredients` (
    `medicine_id` INTEGER UNSIGNED NOT NULL,
    `ingredient_id` INTEGER UNSIGNED NOT NULL,
    `strength_mg` DECIMAL(10, 3) NOT NULL,

    PRIMARY KEY (`medicine_id`, `ingredient_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dose_rules` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `ingredient_id` INTEGER UNSIGNED NOT NULL,
    `route` ENUM('ORAL', 'RECTAL', 'INJECTION', 'INHALED', 'TOPICAL') NOT NULL,
    `min_age_days` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `max_age_days` SMALLINT UNSIGNED NOT NULL,
    `min_mg_kg_day` DECIMAL(8, 3) NOT NULL,
    `max_mg_kg_day` DECIMAL(8, 3) NOT NULL,
    `max_mg_day` DECIMAL(10, 3) NOT NULL,
    `source` VARCHAR(255) NOT NULL,
    `approved_by_id` INTEGER UNSIGNED NULL,
    `approved_at` DATETIME(0) NULL,

    UNIQUE INDEX `dose_rules_ingredient_id_route_min_age_days_key`(`ingredient_id`, `route`, `min_age_days`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `prescriptions` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `consultation_id` INTEGER UNSIGNED NOT NULL,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `weight_kg` DECIMAL(5, 2) NULL,
    `verify_code` CHAR(36) NOT NULL,
    `note` TEXT NULL,
    `allergies_checked_at` DATETIME(0) NULL,
    `dispensed_at` DATETIME(0) NULL,
    `cancelled_at` DATETIME(0) NULL,
    `cancel_reason` VARCHAR(255) NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `prescriptions_verify_code_key`(`verify_code`),
    INDEX `prescriptions_doctor_id_created_at_idx`(`doctor_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `prescription_items` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `prescription_id` INTEGER UNSIGNED NOT NULL,
    `position` TINYINT UNSIGNED NOT NULL,
    `medicine_id` INTEGER UNSIGNED NULL,
    `medicine_name` VARCHAR(200) NOT NULL,
    `amount_per_dose` DECIMAL(8, 3) NULL,
    `dose_text` VARCHAR(100) NOT NULL,
    `times_per_day` TINYINT UNSIGNED NOT NULL,
    `duration_days` SMALLINT UNSIGNED NOT NULL,
    `instructions` VARCHAR(255) NULL,
    `antibiotic_reason` VARCHAR(255) NULL,
    `override_reason` VARCHAR(255) NULL,

    UNIQUE INDEX `prescription_items_prescription_id_position_key`(`prescription_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `prescription_templates` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `note` TEXT NULL,
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `prescription_templates_doctor_id_name_key`(`doctor_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `prescription_template_items` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `template_id` INTEGER UNSIGNED NOT NULL,
    `position` TINYINT UNSIGNED NOT NULL,
    `medicine_id` INTEGER UNSIGNED NOT NULL,
    `amount_per_dose` DECIMAL(8, 3) NULL,
    `amount_per_kg` DECIMAL(8, 4) NULL,
    `times_per_day` TINYINT UNSIGNED NOT NULL,
    `duration_days` SMALLINT UNSIGNED NOT NULL,
    `instructions` VARCHAR(255) NULL,

    UNIQUE INDEX `prescription_template_items_template_id_position_key`(`template_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vaccines` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `category` VARCHAR(100) NULL,
    `manufacturer` VARCHAR(100) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `vaccines_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vaccine_schedule` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `vaccine_id` INTEGER UNSIGNED NOT NULL,
    `dose_number` TINYINT UNSIGNED NOT NULL,
    `due_age_days` SMALLINT UNSIGNED NOT NULL,
    `min_age_days` SMALLINT UNSIGNED NOT NULL,
    `min_gap_days` SMALLINT UNSIGNED NULL,
    `is_compulsory` BOOLEAN NOT NULL,
    `source` VARCHAR(255) NOT NULL,
    `valid_from` DATE NOT NULL,
    `approved_by_id` INTEGER UNSIGNED NULL,
    `approved_at` DATETIME(0) NULL,

    UNIQUE INDEX `vaccine_schedule_vaccine_id_dose_number_valid_from_key`(`vaccine_id`, `dose_number`, `valid_from`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vaccine_batches` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `vaccine_id` INTEGER UNSIGNED NOT NULL,
    `batch_number` VARCHAR(50) NOT NULL,
    `expires_on` DATE NOT NULL,

    UNIQUE INDEX `vaccine_batches_vaccine_id_batch_number_key`(`vaccine_id`, `batch_number`),
    UNIQUE INDEX `vaccine_batches_id_vaccine_id_key`(`id`, `vaccine_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vaccinations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `child_id` INTEGER UNSIGNED NOT NULL,
    `vaccine_id` INTEGER UNSIGNED NOT NULL,
    `dose_number` TINYINT UNSIGNED NULL,
    `given_on` DATE NOT NULL,
    `given_elsewhere` BOOLEAN NOT NULL DEFAULT false,
    `batch_id` INTEGER UNSIGNED NULL,
    `given_by_id` INTEGER UNSIGNED NULL,
    `recorded_by_id` INTEGER UNSIGNED NOT NULL,
    `visit_id` INTEGER UNSIGNED NULL,
    `note` VARCHAR(500) NULL,
    `voided_at` DATETIME(0) NULL,
    `void_reason` VARCHAR(255) NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `vaccinations_given_on_idx`(`given_on`),
    UNIQUE INDEX `vaccinations_child_id_vaccine_id_dose_number_key`(`child_id`, `vaccine_id`, `dose_number`),
    UNIQUE INDEX `vaccinations_id_batch_id_key`(`id`, `batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_moves` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `batch_id` INTEGER UNSIGNED NOT NULL,
    `change_by` INTEGER NOT NULL,
    `reason` ENUM('RECEIVED', 'GIVEN', 'RETURNED', 'WASTED', 'EXPIRED', 'COUNTED') NOT NULL,
    `vaccination_id` INTEGER UNSIGNED NULL,
    `note` VARCHAR(255) NULL,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `stock_moves_vaccination_id_reason_key`(`vaccination_id`, `reason`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `growth_references` (
    `indicator` ENUM('WEIGHT_FOR_AGE', 'HEIGHT_FOR_AGE', 'HEAD_FOR_AGE') NOT NULL,
    `sex` ENUM('MALE', 'FEMALE') NOT NULL,
    `age_days` SMALLINT UNSIGNED NOT NULL,
    `l` DECIMAL(9, 5) NOT NULL,
    `m` DECIMAL(9, 5) NOT NULL,
    `s` DECIMAL(9, 5) NOT NULL,

    PRIMARY KEY (`indicator`, `sex`, `age_days`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `messages` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `child_id` INTEGER UNSIGNED NOT NULL,
    `guardian_id` INTEGER UNSIGNED NOT NULL,
    `consent_id` INTEGER UNSIGNED NOT NULL,
    `visit_id` INTEGER UNSIGNED NULL,
    `schedule_id` INTEGER UNSIGNED NULL,
    `channel` ENUM('SMS', 'WHATSAPP', 'CALL') NOT NULL,
    `template` VARCHAR(50) NOT NULL,
    `send_at` DATETIME(0) NOT NULL,
    `status` ENUM('WAITING', 'SENT', 'DELIVERED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'WAITING',
    `sent_at` DATETIME(0) NULL,
    `provider_ref` VARCHAR(100) NULL,
    `error` VARCHAR(255) NULL,
    `dedupe_key` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `messages_dedupe_key_key`(`dedupe_key`),
    INDEX `messages_status_send_at_idx`(`status`, `send_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `doctor_hours` ADD CONSTRAINT `doctor_hours_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `doctor_absences` ADD CONSTRAINT `doctor_absences_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_guardian_id_fkey` FOREIGN KEY (`guardian_id`) REFERENCES `guardians`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `children` ADD CONSTRAINT `children_id_primary_guardian_id_fkey` FOREIGN KEY (`id`, `primary_guardian_id`) REFERENCES `child_guardians`(`child_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `child_guardians` ADD CONSTRAINT `child_guardians_child_id_fkey` FOREIGN KEY (`child_id`) REFERENCES `children`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `child_guardians` ADD CONSTRAINT `child_guardians_guardian_id_fkey` FOREIGN KEY (`guardian_id`) REFERENCES `guardians`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consents` ADD CONSTRAINT `consents_child_id_guardian_id_fkey` FOREIGN KEY (`child_id`, `guardian_id`) REFERENCES `child_guardians`(`child_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consents` ADD CONSTRAINT `consents_attachment_id_child_id_fkey` FOREIGN KEY (`attachment_id`, `child_id`) REFERENCES `attachments`(`id`, `child_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consents` ADD CONSTRAINT `consents_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_child_id_fkey` FOREIGN KEY (`child_id`) REFERENCES `children`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_visit_id_child_id_fkey` FOREIGN KEY (`visit_id`, `child_id`) REFERENCES `visits`(`id`, `child_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_uploaded_by_id_fkey` FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_child_id_fkey` FOREIGN KEY (`child_id`) REFERENCES `children`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_cancelled_by_id_fkey` FOREIGN KEY (`cancelled_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_child_id_requested_by_id_fkey` FOREIGN KEY (`child_id`, `requested_by_id`) REFERENCES `child_guardians`(`child_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `measurements` ADD CONSTRAINT `measurements_visit_id_fkey` FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `measurements` ADD CONSTRAINT `measurements_taken_by_id_fkey` FOREIGN KEY (`taken_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_visit_id_fkey` FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_reverses_id_visit_id_fkey` FOREIGN KEY (`reverses_id`, `visit_id`) REFERENCES `payments`(`id`, `visit_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_taken_by_id_fkey` FOREIGN KEY (`taken_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_voided_by_id_fkey` FOREIGN KEY (`voided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consultations` ADD CONSTRAINT `consultations_visit_id_fkey` FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consultations` ADD CONSTRAINT `consultations_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consultation_addenda` ADD CONSTRAINT `consultation_addenda_consultation_id_fkey` FOREIGN KEY (`consultation_id`) REFERENCES `consultations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `consultation_addenda` ADD CONSTRAINT `consultation_addenda_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `diagnoses` ADD CONSTRAINT `diagnoses_consultation_id_fkey` FOREIGN KEY (`consultation_id`) REFERENCES `consultations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `allergies` ADD CONSTRAINT `allergies_child_id_fkey` FOREIGN KEY (`child_id`) REFERENCES `children`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `allergies` ADD CONSTRAINT `allergies_ingredient_id_fkey` FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `allergies` ADD CONSTRAINT `allergies_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `medicine_ingredients` ADD CONSTRAINT `medicine_ingredients_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `medicine_ingredients` ADD CONSTRAINT `medicine_ingredients_ingredient_id_fkey` FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `dose_rules` ADD CONSTRAINT `dose_rules_ingredient_id_fkey` FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `dose_rules` ADD CONSTRAINT `dose_rules_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescriptions` ADD CONSTRAINT `prescriptions_consultation_id_fkey` FOREIGN KEY (`consultation_id`) REFERENCES `consultations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescriptions` ADD CONSTRAINT `prescriptions_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescription_items` ADD CONSTRAINT `prescription_items_prescription_id_fkey` FOREIGN KEY (`prescription_id`) REFERENCES `prescriptions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescription_items` ADD CONSTRAINT `prescription_items_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescription_templates` ADD CONSTRAINT `prescription_templates_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescription_template_items` ADD CONSTRAINT `prescription_template_items_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `prescription_templates`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `prescription_template_items` ADD CONSTRAINT `prescription_template_items_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccine_schedule` ADD CONSTRAINT `vaccine_schedule_vaccine_id_fkey` FOREIGN KEY (`vaccine_id`) REFERENCES `vaccines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccine_schedule` ADD CONSTRAINT `vaccine_schedule_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccine_batches` ADD CONSTRAINT `vaccine_batches_vaccine_id_fkey` FOREIGN KEY (`vaccine_id`) REFERENCES `vaccines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_child_id_fkey` FOREIGN KEY (`child_id`) REFERENCES `children`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_vaccine_id_fkey` FOREIGN KEY (`vaccine_id`) REFERENCES `vaccines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_batch_id_vaccine_id_fkey` FOREIGN KEY (`batch_id`, `vaccine_id`) REFERENCES `vaccine_batches`(`id`, `vaccine_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_visit_id_child_id_fkey` FOREIGN KEY (`visit_id`, `child_id`) REFERENCES `visits`(`id`, `child_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_given_by_id_fkey` FOREIGN KEY (`given_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stock_moves` ADD CONSTRAINT `stock_moves_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `vaccine_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stock_moves` ADD CONSTRAINT `stock_moves_vaccination_id_batch_id_fkey` FOREIGN KEY (`vaccination_id`, `batch_id`) REFERENCES `vaccinations`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stock_moves` ADD CONSTRAINT `stock_moves_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_consent_id_child_id_guardian_id_fkey` FOREIGN KEY (`consent_id`, `child_id`, `guardian_id`) REFERENCES `consents`(`id`, `child_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_visit_id_child_id_fkey` FOREIGN KEY (`visit_id`, `child_id`) REFERENCES `visits`(`id`, `child_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_schedule_id_fkey` FOREIGN KEY (`schedule_id`) REFERENCES `vaccine_schedule`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Rules Prisma cannot express. Tested in test/schema.spec.ts.

ALTER TABLE `doctor_hours`
  ADD CONSTRAINT `doctor_hours_valid` CHECK (`weekday` <= 6 AND `start_minute` < `end_minute` AND `end_minute` <= 1440 AND `slot_minutes` >= 5);
ALTER TABLE `doctor_absences`
  ADD CONSTRAINT `doctor_absences_order` CHECK (`ends_on` >= `starts_on`);
ALTER TABLE `consents`
  ADD CONSTRAINT `consents_order` CHECK (`withdrawn_at` IS NULL OR `withdrawn_at` >= `given_at`);

ALTER TABLE `visits`
  ADD CONSTRAINT `visits_time_order` CHECK (`ends_at` > `starts_at`),
  ADD CONSTRAINT `visits_fee` CHECK (`fee` >= 0),
  ADD CONSTRAINT `visits_one_origin` CHECK ((`created_by_id` IS NULL) <> (`requested_by_id` IS NULL)),
  ADD CONSTRAINT `visits_queue_pair` CHECK ((`queue_date` IS NULL) = (`queue_number` IS NULL)),
  ADD CONSTRAINT `visits_cancelled` CHECK ((`status` = 'CANCELLED') = (`cancelled_at` IS NOT NULL)),
  ADD CONSTRAINT `visits_completed` CHECK ((`status` = 'COMPLETED') = (`completed_at` IS NOT NULL));

-- Wide limits: they catch a slipped decimal point, not an unusual child.
ALTER TABLE `measurements`
  ADD CONSTRAINT `measurements_not_empty` CHECK (COALESCE(`weight_kg`, `height_cm`, `head_cm`, `temperature_c`) IS NOT NULL),
  ADD CONSTRAINT `measurements_range` CHECK (
    (`weight_kg` IS NULL OR `weight_kg` BETWEEN 0.3 AND 300) AND (`height_cm` IS NULL OR `height_cm` BETWEEN 20 AND 230)
    AND (`head_cm` IS NULL OR `head_cm` BETWEEN 15 AND 70) AND (`temperature_c` IS NULL OR `temperature_c` BETWEEN 25 AND 45));

ALTER TABLE `payments`
  ADD CONSTRAINT `payments_sign` CHECK ((`reverses_id` IS NULL AND `amount` > 0) OR (`reverses_id` IS NOT NULL AND `amount` < 0));
ALTER TABLE `ledger_entries`
  ADD CONSTRAINT `ledger_entries_amount` CHECK (`amount` > 0),
  ADD CONSTRAINT `ledger_entries_void` CHECK ((`voided_at` IS NULL) = (`void_reason` IS NULL) AND (`voided_at` IS NULL) = (`voided_by_id` IS NULL));

ALTER TABLE `diagnoses` ADD CONSTRAINT `diagnoses_position` CHECK (`position` >= 1);
ALTER TABLE `allergies` ADD CONSTRAINT `allergies_end` CHECK ((`ended_at` IS NULL) = (`ended_reason` IS NULL));

ALTER TABLE `medicines` ADD CONSTRAINT `medicines_amount` CHECK (`per_amount` > 0);
ALTER TABLE `medicine_ingredients` ADD CONSTRAINT `medicine_ingredients_strength` CHECK (`strength_mg` > 0);
ALTER TABLE `dose_rules`
  ADD CONSTRAINT `dose_rules_range` CHECK (`min_age_days` < `max_age_days` AND `min_mg_kg_day` > 0 AND `min_mg_kg_day` <= `max_mg_kg_day` AND `max_mg_day` > 0),
  ADD CONSTRAINT `dose_rules_approval` CHECK ((`approved_at` IS NULL) = (`approved_by_id` IS NULL));
ALTER TABLE `prescriptions`
  ADD CONSTRAINT `prescriptions_cancel` CHECK ((`cancelled_at` IS NULL) = (`cancel_reason` IS NULL)),
  ADD CONSTRAINT `prescriptions_one_end` CHECK (`cancelled_at` IS NULL OR `dispensed_at` IS NULL);
ALTER TABLE `prescription_items`
  ADD CONSTRAINT `prescription_items_dose` CHECK (`times_per_day` BETWEEN 1 AND 24 AND `duration_days` BETWEEN 1 AND 365 AND (`amount_per_dose` IS NULL OR `amount_per_dose` > 0));
ALTER TABLE `prescription_template_items`
  ADD CONSTRAINT `template_items_one_amount` CHECK ((`amount_per_dose` IS NULL) <> (`amount_per_kg` IS NULL)),
  ADD CONSTRAINT `template_items_dose` CHECK (`times_per_day` BETWEEN 1 AND 24 AND `duration_days` BETWEEN 1 AND 365 AND COALESCE(`amount_per_dose`, `amount_per_kg`) > 0);

ALTER TABLE `vaccine_schedule`
  ADD CONSTRAINT `vaccine_schedule_ages` CHECK (`dose_number` >= 1 AND `min_age_days` <= `due_age_days`),
  ADD CONSTRAINT `vaccine_schedule_approval` CHECK ((`approved_at` IS NULL) = (`approved_by_id` IS NULL));
ALTER TABLE `vaccinations`
  ADD CONSTRAINT `vaccinations_void` CHECK ((`voided_at` IS NULL) = (`dose_number` IS NOT NULL) AND (`voided_at` IS NULL) = (`void_reason` IS NULL)),
  ADD CONSTRAINT `vaccinations_origin` CHECK (
    (`given_elsewhere` AND `batch_id` IS NULL AND `given_by_id` IS NULL) OR (NOT `given_elsewhere` AND `batch_id` IS NOT NULL AND `given_by_id` IS NOT NULL));
ALTER TABLE `stock_moves`
  ADD CONSTRAINT `stock_moves_sign` CHECK (
    (`reason` IN ('RECEIVED', 'RETURNED') AND `change_by` > 0) OR (`reason` IN ('GIVEN', 'WASTED', 'EXPIRED') AND `change_by` < 0) OR (`reason` = 'COUNTED' AND `change_by` <> 0)),
  ADD CONSTRAINT `stock_moves_dose` CHECK ((`reason` IN ('GIVEN', 'RETURNED')) = (`vaccination_id` IS NOT NULL));

ALTER TABLE `messages`
  ADD CONSTRAINT `messages_one_subject` CHECK ((`visit_id` IS NULL) <> (`schedule_id` IS NULL));

-- Append only, even for someone with direct access to the tables.
CREATE TRIGGER `payments_no_update` BEFORE UPDATE ON `payments` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payments is append only';
CREATE TRIGGER `payments_no_delete` BEFORE DELETE ON `payments` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payments is append only';
CREATE TRIGGER `audit_logs_no_update` BEFORE UPDATE ON `audit_logs` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append only';
CREATE TRIGGER `audit_logs_no_delete` BEFORE DELETE ON `audit_logs` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append only';
CREATE TRIGGER `stock_moves_no_update` BEFORE UPDATE ON `stock_moves` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'stock_moves is append only';
CREATE TRIGGER `stock_moves_no_delete` BEFORE DELETE ON `stock_moves` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'stock_moves is append only';
