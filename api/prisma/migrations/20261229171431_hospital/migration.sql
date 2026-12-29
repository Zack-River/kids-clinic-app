-- AlterTable
ALTER TABLE `patient_guardians` MODIFY `relationship` ENUM('MOTHER', 'FATHER', 'GRANDPARENT', 'SPOUSE', 'SIBLING', 'SON_OR_DAUGHTER', 'SELF', 'OTHER') NOT NULL;

-- AlterTable
ALTER TABLE `payments` ADD COLUMN `bill_id` INTEGER UNSIGNED NULL,
    MODIFY `visit_id` INTEGER UNSIGNED NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `department_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `position_id` INTEGER UNSIGNED NULL;

-- AlterTable
ALTER TABLE `visits` ADD COLUMN `department_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `service_id` INTEGER UNSIGNED NULL;

-- CreateTable
CREATE TABLE `departments` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name_ar` VARCHAR(80) NOT NULL,
    `name_en` VARCHAR(80) NOT NULL,
    `kind` ENUM('CLINIC', 'WARD', 'EMERGENCY', 'THEATRE', 'LAB', 'OFFICE') NOT NULL DEFAULT 'CLINIC',
    `location` VARCHAR(100) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `departments_kind_name_en_key`(`kind`, `name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `positions` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name_ar` VARCHAR(60) NOT NULL,
    `name_en` VARCHAR(60) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `positions_name_en_key`(`name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `position_permissions` (
    `position_id` INTEGER UNSIGNED NOT NULL,
    `permission` VARCHAR(30) NOT NULL,

    PRIMARY KEY (`position_id`, `permission`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `services` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name_ar` VARCHAR(100) NOT NULL,
    `name_en` VARCHAR(100) NOT NULL,
    `department_id` INTEGER UNSIGNED NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `minutes` SMALLINT UNSIGNED NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `custom_fields` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `place` ENUM('PATIENT', 'VISIT', 'ADMISSION', 'SURGERY') NOT NULL,
    `department_id` INTEGER UNSIGNED NULL,
    `name_ar` VARCHAR(100) NOT NULL,
    `name_en` VARCHAR(100) NOT NULL,
    `kind` ENUM('TEXT', 'LONG_TEXT', 'NUMBER', 'DATE', 'YES_NO', 'CHOICE', 'CHOICES') NOT NULL,
    `unit` VARCHAR(20) NULL,
    `minimum` DECIMAL(12, 3) NULL,
    `maximum` DECIMAL(12, 3) NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT false,
    `is_medical` BOOLEAN NOT NULL DEFAULT true,
    `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `custom_fields_place_is_active_position_idx`(`place`, `is_active`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `custom_options` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `field_id` INTEGER UNSIGNED NOT NULL,
    `name_ar` VARCHAR(80) NOT NULL,
    `name_en` VARCHAR(80) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `custom_options_field_id_name_en_key`(`field_id`, `name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `custom_answers` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `field_id` INTEGER UNSIGNED NOT NULL,
    `patient_id` INTEGER UNSIGNED NULL,
    `visit_id` INTEGER UNSIGNED NULL,
    `admission_id` INTEGER UNSIGNED NULL,
    `surgery_id` INTEGER UNSIGNED NULL,
    `value` VARCHAR(2000) NOT NULL,
    `saved_by_id` INTEGER UNSIGNED NOT NULL,
    `saved_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `custom_answers_patient_id_field_id_key`(`patient_id`, `field_id`),
    UNIQUE INDEX `custom_answers_visit_id_field_id_key`(`visit_id`, `field_id`),
    UNIQUE INDEX `custom_answers_admission_id_field_id_key`(`admission_id`, `field_id`),
    UNIQUE INDEX `custom_answers_surgery_id_field_id_key`(`surgery_id`, `field_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rooms` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `department_id` INTEGER UNSIGNED NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `kind` ENUM('WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION') NOT NULL DEFAULT 'WARD',
    `guests` ENUM('ANY', 'MALE', 'FEMALE') NOT NULL DEFAULT 'ANY',
    `night_price` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `rooms_department_id_name_key`(`department_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `beds` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `room_id` INTEGER UNSIGNED NOT NULL,
    `label` VARCHAR(20) NOT NULL,
    `state` ENUM('READY', 'CLEANING', 'CLOSED') NOT NULL DEFAULT 'READY',

    UNIQUE INDEX `beds_room_id_label_key`(`room_id`, `label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admissions` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER UNSIGNED NOT NULL,
    `open_patient_id` INTEGER UNSIGNED NULL,
    `department_id` INTEGER UNSIGNED NOT NULL,
    `doctor_id` INTEGER UNSIGNED NOT NULL,
    `kind` ENUM('PLANNED', 'EMERGENCY') NOT NULL DEFAULT 'PLANNED',
    `status` ENUM('WAITING', 'ADMITTED', 'DISCHARGED', 'CANCELLED') NOT NULL DEFAULT 'WAITING',
    `reason` VARCHAR(500) NOT NULL,
    `room_kind` ENUM('WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION') NOT NULL DEFAULT 'WARD',
    `priority` TINYINT UNSIGNED NOT NULL DEFAULT 3,
    `weight_kg` DECIMAL(5, 2) NULL,
    `expected_from` DATETIME(0) NOT NULL,
    `expected_to` DATETIME(0) NOT NULL,
    `admitted_at` DATETIME(0) NULL,
    `ended_at` DATETIME(0) NULL,
    `outcome` ENUM('HOME', 'TRANSFERRED', 'AGAINST_ADVICE', 'DIED') NULL,
    `summary` TEXT NULL,
    `created_by_id` INTEGER UNSIGNED NOT NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `admissions_open_patient_id_key`(`open_patient_id`),
    INDEX `admissions_status_priority_expected_from_idx`(`status`, `priority`, `expected_from`),
    INDEX `admissions_patient_id_created_at_idx`(`patient_id`, `created_at`),
    INDEX `admissions_department_id_status_idx`(`department_id`, `status`),
    INDEX `admissions_ended_at_idx`(`ended_at`),
    UNIQUE INDEX `admissions_id_patient_id_key`(`id`, `patient_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bed_stays` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `admission_id` INTEGER UNSIGNED NOT NULL,
    `bed_id` INTEGER UNSIGNED NOT NULL,
    `status` ENUM('RESERVED', 'OCCUPIED', 'ENDED', 'CANCELLED') NOT NULL,
    `occupied_bed_id` INTEGER UNSIGNED NULL,
    `open_admission_id` INTEGER UNSIGNED NULL,
    `starts_at` DATETIME(0) NOT NULL,
    `ends_at` DATETIME(0) NOT NULL,
    `night_price` DECIMAL(10, 2) NOT NULL,
    `placed_by_id` INTEGER UNSIGNED NOT NULL,

    UNIQUE INDEX `bed_stays_occupied_bed_id_key`(`occupied_bed_id`),
    UNIQUE INDEX `bed_stays_open_admission_id_key`(`open_admission_id`),
    INDEX `bed_stays_bed_id_status_starts_at_idx`(`bed_id`, `status`, `starts_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vital_signs` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `admission_id` INTEGER UNSIGNED NULL,
    `emergency_id` INTEGER UNSIGNED NULL,
    `respiration` TINYINT UNSIGNED NOT NULL,
    `oxygen` TINYINT UNSIGNED NOT NULL,
    `on_oxygen` BOOLEAN NOT NULL DEFAULT false,
    `systolic` SMALLINT UNSIGNED NOT NULL,
    `diastolic` SMALLINT UNSIGNED NULL,
    `pulse` SMALLINT UNSIGNED NOT NULL,
    `consciousness` ENUM('ALERT', 'CONFUSED', 'VOICE', 'PAIN', 'UNRESPONSIVE') NOT NULL DEFAULT 'ALERT',
    `temperature_c` DECIMAL(3, 1) NOT NULL,
    `pain` TINYINT UNSIGNED NULL,
    `score` TINYINT UNSIGNED NULL,
    `taken_by_id` INTEGER UNSIGNED NOT NULL,
    `taken_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `vital_signs_admission_id_taken_at_idx`(`admission_id`, `taken_at`),
    INDEX `vital_signs_emergency_id_taken_at_idx`(`emergency_id`, `taken_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ward_notes` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `admission_id` INTEGER UNSIGNED NOT NULL,
    `author_id` INTEGER UNSIGNED NOT NULL,
    `note` TEXT NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `ward_notes_admission_id_created_at_idx`(`admission_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ward_medicines` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `admission_id` INTEGER UNSIGNED NOT NULL,
    `medicine_id` INTEGER UNSIGNED NOT NULL,
    `amount_per_dose` DECIMAL(8, 3) NOT NULL,
    `every_hours` TINYINT UNSIGNED NOT NULL,
    `starts_at` DATETIME(0) NOT NULL,
    `ends_at` DATETIME(0) NOT NULL,
    `instructions` VARCHAR(255) NULL,
    `override_reason` VARCHAR(255) NULL,
    `ordered_by_id` INTEGER UNSIGNED NOT NULL,
    `stopped_at` DATETIME(0) NULL,
    `stop_reason` VARCHAR(255) NULL,

    INDEX `ward_medicines_admission_id_ends_at_idx`(`admission_id`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ward_doses` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `ward_medicine_id` INTEGER UNSIGNED NOT NULL,
    `due_at` DATETIME(0) NOT NULL,
    `state` ENUM('GIVEN', 'REFUSED', 'HELD') NOT NULL,
    `note` VARCHAR(255) NULL,
    `done_by_id` INTEGER UNSIGNED NOT NULL,
    `done_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `ward_doses_ward_medicine_id_due_at_key`(`ward_medicine_id`, `due_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `theatres` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `department_id` INTEGER UNSIGNED NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `open_minute` SMALLINT UNSIGNED NOT NULL DEFAULT 480,
    `close_minute` SMALLINT UNSIGNED NOT NULL DEFAULT 960,
    `turnover_minutes` TINYINT UNSIGNED NOT NULL DEFAULT 20,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `theatres_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `equipment` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name_ar` VARCHAR(80) NOT NULL,
    `name_en` VARCHAR(80) NOT NULL,
    `count` SMALLINT UNSIGNED NOT NULL,

    UNIQUE INDEX `equipment_name_en_key`(`name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `procedures` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `department_id` INTEGER UNSIGNED NOT NULL,
    `name_ar` VARCHAR(120) NOT NULL,
    `name_en` VARCHAR(120) NOT NULL,
    `minutes` SMALLINT UNSIGNED NOT NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `has_side` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `procedures_department_id_name_en_key`(`department_id`, `name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `procedure_equipment` (
    `procedure_id` INTEGER UNSIGNED NOT NULL,
    `equipment_id` INTEGER UNSIGNED NOT NULL,

    PRIMARY KEY (`procedure_id`, `equipment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `surgeries` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER UNSIGNED NOT NULL,
    `admission_id` INTEGER UNSIGNED NULL,
    `procedure_id` INTEGER UNSIGNED NOT NULL,
    `surgeon_id` INTEGER UNSIGNED NOT NULL,
    `side` ENUM('NONE', 'LEFT', 'RIGHT', 'BOTH') NOT NULL DEFAULT 'NONE',
    `urgency` ENUM('PLANNED', 'URGENT', 'EMERGENCY') NOT NULL DEFAULT 'PLANNED',
    `status` ENUM('REQUESTED', 'SCHEDULED', 'IN_THEATRE', 'RECOVERY', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `wanted_by` DATE NOT NULL,
    `minutes` SMALLINT UNSIGNED NOT NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `note` VARCHAR(1000) NULL,
    `theatre_id` INTEGER UNSIGNED NULL,
    `starts_at` DATETIME(0) NULL,
    `ends_at` DATETIME(0) NULL,
    `entered_at` DATETIME(0) NULL,
    `left_at` DATETIME(0) NULL,
    `completed_at` DATETIME(0) NULL,
    `report` TEXT NULL,
    `cancel_reason` VARCHAR(255) NULL,
    `created_by_id` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,

    INDEX `surgeries_theatre_id_starts_at_idx`(`theatre_id`, `starts_at`),
    INDEX `surgeries_status_wanted_by_idx`(`status`, `wanted_by`),
    INDEX `surgeries_starts_at_idx`(`starts_at`),
    INDEX `surgeries_patient_id_created_at_idx`(`patient_id`, `created_at`),
    INDEX `surgeries_procedure_id_status_idx`(`procedure_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `surgery_members` (
    `surgery_id` INTEGER UNSIGNED NOT NULL,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `part` ENUM('SURGEON', 'ASSISTANT', 'ANAESTHETIST', 'NURSE') NOT NULL,

    PRIMARY KEY (`surgery_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `safety_checks` (
    `surgery_id` INTEGER UNSIGNED NOT NULL,
    `step` ENUM('SIGN_IN', 'TIME_OUT', 'SIGN_OUT') NOT NULL,
    `item` VARCHAR(30) NOT NULL,
    `done_by_id` INTEGER UNSIGNED NOT NULL,
    `done_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`surgery_id`, `item`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `emergency_cases` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER UNSIGNED NULL,
    `known_as` VARCHAR(150) NOT NULL,
    `complaint` VARCHAR(500) NOT NULL,
    `status` ENUM('ARRIVED', 'WAITING', 'IN_CARE', 'CLOSED') NOT NULL DEFAULT 'ARRIVED',
    `level` TINYINT UNSIGNED NULL,
    `advised` TINYINT UNSIGNED NULL,
    `arrived_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `triaged_at` DATETIME(0) NULL,
    `triaged_by_id` INTEGER UNSIGNED NULL,
    `doctor_id` INTEGER UNSIGNED NULL,
    `seen_at` DATETIME(0) NULL,
    `closed_at` DATETIME(0) NULL,
    `outcome` ENUM('HOME', 'ADMITTED', 'TRANSFERRED', 'LEFT', 'DIED') NULL,
    `note` TEXT NULL,
    `admission_id` INTEGER UNSIGNED NULL,
    `created_by_id` INTEGER UNSIGNED NOT NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,

    UNIQUE INDEX `emergency_cases_admission_id_key`(`admission_id`),
    INDEX `emergency_cases_status_arrived_at_idx`(`status`, `arrived_at`),
    INDEX `emergency_cases_arrived_at_idx`(`arrived_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `test_types` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `kind` ENUM('LAB', 'IMAGING') NOT NULL DEFAULT 'LAB',
    `name_ar` VARCHAR(100) NOT NULL,
    `name_en` VARCHAR(100) NOT NULL,
    `unit` VARCHAR(20) NULL,
    `low` DECIMAL(12, 3) NULL,
    `high` DECIMAL(12, 3) NULL,
    `critical_low` DECIMAL(12, 3) NULL,
    `critical_high` DECIMAL(12, 3) NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `test_types_name_en_key`(`name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `test_orders` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER UNSIGNED NOT NULL,
    `test_type_id` INTEGER UNSIGNED NOT NULL,
    `visit_id` INTEGER UNSIGNED NULL,
    `admission_id` INTEGER UNSIGNED NULL,
    `emergency_id` INTEGER UNSIGNED NULL,
    `is_urgent` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('ORDERED', 'TAKEN', 'DONE', 'CANCELLED') NOT NULL DEFAULT 'ORDERED',
    `price` DECIMAL(10, 2) NOT NULL,
    `ordered_by_id` INTEGER UNSIGNED NOT NULL,
    `ordered_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `taken_at` DATETIME(0) NULL,
    `value` DECIMAL(12, 3) NULL,
    `report` TEXT NULL,
    `flag` ENUM('NORMAL', 'LOW', 'HIGH', 'CRITICAL') NULL,
    `done_at` DATETIME(0) NULL,
    `done_by_id` INTEGER UNSIGNED NULL,
    `read_at` DATETIME(0) NULL,
    `read_by_id` INTEGER UNSIGNED NULL,
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,

    INDEX `test_orders_status_is_urgent_ordered_at_idx`(`status`, `is_urgent`, `ordered_at`),
    INDEX `test_orders_patient_id_ordered_at_idx`(`patient_id`, `ordered_at`),
    INDEX `test_orders_ordered_by_id_read_at_done_at_idx`(`ordered_by_id`, `read_at`, `done_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `insurers` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(50) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `insurers_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `policies` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER UNSIGNED NOT NULL,
    `insurer_id` INTEGER UNSIGNED NOT NULL,
    `member_number` VARCHAR(50) NOT NULL,
    `percent` DECIMAL(5, 2) NOT NULL,
    `bill_limit` DECIMAL(10, 2) NULL,
    `ends_on` DATE NOT NULL,

    INDEX `policies_patient_id_ends_on_idx`(`patient_id`, `ends_on`),
    UNIQUE INDEX `policies_insurer_id_member_number_patient_id_key`(`insurer_id`, `member_number`, `patient_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bills` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER UNSIGNED NOT NULL,
    `admission_id` INTEGER UNSIGNED NULL,
    `policy_id` INTEGER UNSIGNED NULL,
    `status` ENUM('OPEN', 'ISSUED', 'VOIDED') NOT NULL DEFAULT 'OPEN',
    `total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `insurer_share` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `issued_at` DATETIME(0) NULL,
    `claim` ENUM('NONE', 'SENT', 'PAID', 'REFUSED') NOT NULL DEFAULT 'NONE',
    `claim_note` VARCHAR(255) NULL,
    `created_by_id` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `version` INTEGER UNSIGNED NOT NULL DEFAULT 0,

    UNIQUE INDEX `bills_admission_id_key`(`admission_id`),
    INDEX `bills_status_created_at_idx`(`status`, `created_at`),
    INDEX `bills_claim_issued_at_idx`(`claim`, `issued_at`),
    INDEX `bills_patient_id_idx`(`patient_id`),
    UNIQUE INDEX `bills_admission_id_patient_id_key`(`admission_id`, `patient_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bill_lines` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `bill_id` INTEGER UNSIGNED NOT NULL,
    `kind` ENUM('BED', 'SURGERY', 'TEST', 'OTHER') NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `quantity` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    `price` DECIMAL(10, 2) NOT NULL,
    `source` VARCHAR(40) NULL,

    UNIQUE INDEX `bill_lines_source_key`(`source`),
    INDEX `bill_lines_bill_id_idx`(`bill_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `payments_bill_id_idx` ON `payments`(`bill_id`);

-- CreateIndex
CREATE UNIQUE INDEX `payments_id_bill_id_key` ON `payments`(`id`, `bill_id`);

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_position_id_fkey` FOREIGN KEY (`position_id`) REFERENCES `positions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `visits` ADD CONSTRAINT `visits_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_bill_id_fkey` FOREIGN KEY (`bill_id`) REFERENCES `bills`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_reverses_id_bill_id_fkey` FOREIGN KEY (`reverses_id`, `bill_id`) REFERENCES `payments`(`id`, `bill_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `position_permissions` ADD CONSTRAINT `position_permissions_position_id_fkey` FOREIGN KEY (`position_id`) REFERENCES `positions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `services` ADD CONSTRAINT `services_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_fields` ADD CONSTRAINT `custom_fields_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_options` ADD CONSTRAINT `custom_options_field_id_fkey` FOREIGN KEY (`field_id`) REFERENCES `custom_fields`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_field_id_fkey` FOREIGN KEY (`field_id`) REFERENCES `custom_fields`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_visit_id_fkey` FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_surgery_id_fkey` FOREIGN KEY (`surgery_id`) REFERENCES `surgeries`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_saved_by_id_fkey` FOREIGN KEY (`saved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `beds` ADD CONSTRAINT `beds_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `admissions` ADD CONSTRAINT `admissions_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `admissions` ADD CONSTRAINT `admissions_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `admissions` ADD CONSTRAINT `admissions_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `admissions` ADD CONSTRAINT `admissions_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bed_stays` ADD CONSTRAINT `bed_stays_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bed_stays` ADD CONSTRAINT `bed_stays_bed_id_fkey` FOREIGN KEY (`bed_id`) REFERENCES `beds`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bed_stays` ADD CONSTRAINT `bed_stays_placed_by_id_fkey` FOREIGN KEY (`placed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vital_signs` ADD CONSTRAINT `vital_signs_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vital_signs` ADD CONSTRAINT `vital_signs_emergency_id_fkey` FOREIGN KEY (`emergency_id`) REFERENCES `emergency_cases`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `vital_signs` ADD CONSTRAINT `vital_signs_taken_by_id_fkey` FOREIGN KEY (`taken_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_notes` ADD CONSTRAINT `ward_notes_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_notes` ADD CONSTRAINT `ward_notes_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_medicines` ADD CONSTRAINT `ward_medicines_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_medicines` ADD CONSTRAINT `ward_medicines_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_medicines` ADD CONSTRAINT `ward_medicines_ordered_by_id_fkey` FOREIGN KEY (`ordered_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_doses` ADD CONSTRAINT `ward_doses_ward_medicine_id_fkey` FOREIGN KEY (`ward_medicine_id`) REFERENCES `ward_medicines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ward_doses` ADD CONSTRAINT `ward_doses_done_by_id_fkey` FOREIGN KEY (`done_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `theatres` ADD CONSTRAINT `theatres_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `procedures` ADD CONSTRAINT `procedures_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `procedure_equipment` ADD CONSTRAINT `procedure_equipment_procedure_id_fkey` FOREIGN KEY (`procedure_id`) REFERENCES `procedures`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `procedure_equipment` ADD CONSTRAINT `procedure_equipment_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgeries` ADD CONSTRAINT `surgeries_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgeries` ADD CONSTRAINT `surgeries_admission_id_patient_id_fkey` FOREIGN KEY (`admission_id`, `patient_id`) REFERENCES `admissions`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgeries` ADD CONSTRAINT `surgeries_procedure_id_fkey` FOREIGN KEY (`procedure_id`) REFERENCES `procedures`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgeries` ADD CONSTRAINT `surgeries_surgeon_id_fkey` FOREIGN KEY (`surgeon_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgeries` ADD CONSTRAINT `surgeries_theatre_id_fkey` FOREIGN KEY (`theatre_id`) REFERENCES `theatres`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgeries` ADD CONSTRAINT `surgeries_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgery_members` ADD CONSTRAINT `surgery_members_surgery_id_fkey` FOREIGN KEY (`surgery_id`) REFERENCES `surgeries`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `surgery_members` ADD CONSTRAINT `surgery_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `safety_checks` ADD CONSTRAINT `safety_checks_surgery_id_fkey` FOREIGN KEY (`surgery_id`) REFERENCES `surgeries`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `safety_checks` ADD CONSTRAINT `safety_checks_done_by_id_fkey` FOREIGN KEY (`done_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `emergency_cases` ADD CONSTRAINT `emergency_cases_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `emergency_cases` ADD CONSTRAINT `emergency_cases_triaged_by_id_fkey` FOREIGN KEY (`triaged_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `emergency_cases` ADD CONSTRAINT `emergency_cases_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `emergency_cases` ADD CONSTRAINT `emergency_cases_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `emergency_cases` ADD CONSTRAINT `emergency_cases_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_test_type_id_fkey` FOREIGN KEY (`test_type_id`) REFERENCES `test_types`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_visit_id_patient_id_fkey` FOREIGN KEY (`visit_id`, `patient_id`) REFERENCES `visits`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_admission_id_patient_id_fkey` FOREIGN KEY (`admission_id`, `patient_id`) REFERENCES `admissions`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_emergency_id_fkey` FOREIGN KEY (`emergency_id`) REFERENCES `emergency_cases`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_ordered_by_id_fkey` FOREIGN KEY (`ordered_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_done_by_id_fkey` FOREIGN KEY (`done_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_read_by_id_fkey` FOREIGN KEY (`read_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `policies` ADD CONSTRAINT `policies_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `policies` ADD CONSTRAINT `policies_insurer_id_fkey` FOREIGN KEY (`insurer_id`) REFERENCES `insurers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_admission_id_patient_id_fkey` FOREIGN KEY (`admission_id`, `patient_id`) REFERENCES `admissions`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_policy_id_fkey` FOREIGN KEY (`policy_id`) REFERENCES `policies`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bill_lines` ADD CONSTRAINT `bill_lines_bill_id_fkey` FOREIGN KEY (`bill_id`) REFERENCES `bills`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `payments` ADD CONSTRAINT `payments_one_subject` CHECK ((`visit_id` IS NULL) <> (`bill_id` IS NULL));
ALTER TABLE `services` ADD CONSTRAINT `services_valid` CHECK (`price` >= 0 AND `minutes` BETWEEN 5 AND 480);
ALTER TABLE `custom_fields` ADD CONSTRAINT `custom_fields_limits` CHECK (`minimum` IS NULL OR `maximum` IS NULL OR `minimum` <= `maximum`);
ALTER TABLE `custom_answers` ADD CONSTRAINT `custom_answers_one_subject` CHECK ((`patient_id` IS NOT NULL) + (`visit_id` IS NOT NULL) + (`admission_id` IS NOT NULL) + (`surgery_id` IS NOT NULL) = 1);
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_price` CHECK (`night_price` >= 0);
ALTER TABLE `admissions`
  ADD CONSTRAINT `admissions_open` CHECK ((`status` IN ('WAITING', 'ADMITTED')) = (`open_patient_id` IS NOT NULL) AND (`open_patient_id` IS NULL OR `open_patient_id` = `patient_id`)),
  ADD CONSTRAINT `admissions_steps` CHECK ((`status` IN ('WAITING', 'CANCELLED') OR `admitted_at` IS NOT NULL) AND (`status` = 'DISCHARGED') = (`outcome` IS NOT NULL) AND (`status` IN ('DISCHARGED', 'CANCELLED')) = (`ended_at` IS NOT NULL)),
  ADD CONSTRAINT `admissions_expected` CHECK (`expected_to` > `expected_from` AND `priority` BETWEEN 1 AND 5);
ALTER TABLE `bed_stays`
  ADD CONSTRAINT `bed_stays_occupied` CHECK ((`status` = 'OCCUPIED') = (`occupied_bed_id` IS NOT NULL) AND (`occupied_bed_id` IS NULL OR `occupied_bed_id` = `bed_id`)),
  ADD CONSTRAINT `bed_stays_open` CHECK ((`status` IN ('RESERVED', 'OCCUPIED')) = (`open_admission_id` IS NOT NULL) AND (`open_admission_id` IS NULL OR `open_admission_id` = `admission_id`)),
  ADD CONSTRAINT `bed_stays_order` CHECK (`ends_at` >= `starts_at`);
ALTER TABLE `vital_signs`
  ADD CONSTRAINT `vital_signs_one_place` CHECK ((`admission_id` IS NULL) <> (`emergency_id` IS NULL)),
  ADD CONSTRAINT `vital_signs_range` CHECK (`respiration` BETWEEN 0 AND 120 AND `oxygen` BETWEEN 0 AND 100 AND `systolic` BETWEEN 0 AND 350 AND `pulse` BETWEEN 0 AND 350 AND `temperature_c` BETWEEN 20 AND 46 AND (`pain` IS NULL OR `pain` <= 10));
ALTER TABLE `ward_medicines`
  ADD CONSTRAINT `ward_medicines_dose` CHECK (`amount_per_dose` > 0 AND `every_hours` BETWEEN 1 AND 72 AND `ends_at` > `starts_at`),
  ADD CONSTRAINT `ward_medicines_stop` CHECK ((`stopped_at` IS NULL) = (`stop_reason` IS NULL));
ALTER TABLE `ward_doses` ADD CONSTRAINT `ward_doses_reason` CHECK (`state` = 'GIVEN' OR `note` IS NOT NULL);
ALTER TABLE `theatres` ADD CONSTRAINT `theatres_hours` CHECK (`open_minute` < `close_minute` AND `close_minute` <= 1440);
ALTER TABLE `procedures` ADD CONSTRAINT `procedures_valid` CHECK (`minutes` BETWEEN 5 AND 1440 AND `price` >= 0);
ALTER TABLE `surgeries`
  ADD CONSTRAINT `surgeries_place` CHECK ((`theatre_id` IS NULL) = (`starts_at` IS NULL) AND (`starts_at` IS NULL) = (`ends_at` IS NULL) AND (`starts_at` IS NULL OR `ends_at` > `starts_at`)),
  ADD CONSTRAINT `surgeries_status` CHECK (`status` IN ('REQUESTED', 'CANCELLED') OR `theatre_id` IS NOT NULL),
  ADD CONSTRAINT `surgeries_cancel` CHECK ((`status` = 'CANCELLED') = (`cancel_reason` IS NOT NULL));
ALTER TABLE `emergency_cases`
  ADD CONSTRAINT `emergency_cases_level` CHECK ((`level` IS NULL OR `level` BETWEEN 1 AND 5) AND (`status` IN ('ARRIVED', 'CLOSED') OR `level` IS NOT NULL)),
  ADD CONSTRAINT `emergency_cases_closed` CHECK ((`status` = 'CLOSED') = (`closed_at` IS NOT NULL) AND (`closed_at` IS NULL) = (`outcome` IS NULL));
ALTER TABLE `test_types` ADD CONSTRAINT `test_types_limits` CHECK ((`low` IS NULL OR `high` IS NULL OR `low` <= `high`) AND `price` >= 0);
ALTER TABLE `test_orders` ADD CONSTRAINT `test_orders_done` CHECK ((`status` = 'DONE') = (`done_at` IS NOT NULL) AND (`done_at` IS NULL) = (`done_by_id` IS NULL) AND (`read_at` IS NULL) = (`read_by_id` IS NULL));
ALTER TABLE `policies` ADD CONSTRAINT `policies_percent` CHECK (`percent` > 0 AND `percent` <= 100 AND (`bill_limit` IS NULL OR `bill_limit` > 0));
ALTER TABLE `bills` ADD CONSTRAINT `bills_share` CHECK (`insurer_share` >= 0 AND `insurer_share` <= `total` AND (`status` <> 'ISSUED' OR `issued_at` IS NOT NULL));
ALTER TABLE `bill_lines` ADD CONSTRAINT `bill_lines_valid` CHECK (`quantity` >= 1 AND `price` >= 0);

CREATE TRIGGER `ward_notes_no_update` BEFORE UPDATE ON `ward_notes` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ward_notes is append only';
CREATE TRIGGER `ward_notes_no_delete` BEFORE DELETE ON `ward_notes` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ward_notes is append only';
