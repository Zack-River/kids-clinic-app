-- Major diseases found during a stay, and the list they are chosen from.
CREATE TABLE `diseases` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name_ar` VARCHAR(100) NOT NULL,
    `name_en` VARCHAR(100) NOT NULL,
    `spread` ENUM('CONTACT', 'DROPLET', 'AIR') NOT NULL,
    `hidden_days` SMALLINT UNSIGNED NOT NULL,
    `watch_days` SMALLINT UNSIGNED NOT NULL,
    `surface_days` SMALLINT UNSIGNED NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `diseases_name_en_key`(`name_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `disease_cases` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `admission_id` INTEGER UNSIGNED NOT NULL,
    `disease_id` INTEGER UNSIGNED NOT NULL,
    `contagious_from` DATETIME(0) NOT NULL,
    `found_at` DATETIME(0) NOT NULL,
    `note` VARCHAR(500) NULL,
    `recorded_by_id` INTEGER UNSIGNED NOT NULL,
    `withdrawn_at` DATETIME(0) NULL,
    `withdraw_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `disease_cases_admission_id_idx`(`admission_id`),
    INDEX `disease_cases_found_at_idx`(`found_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `disease_cases` ADD CONSTRAINT `disease_cases_admission_id_fkey` FOREIGN KEY (`admission_id`) REFERENCES `admissions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `disease_cases` ADD CONSTRAINT `disease_cases_disease_id_fkey` FOREIGN KEY (`disease_id`) REFERENCES `diseases`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `disease_cases` ADD CONSTRAINT `disease_cases_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `diseases` ADD CONSTRAINT `diseases_days` CHECK (`hidden_days` >= 1 AND `hidden_days` <= `watch_days` AND `watch_days` <= 365 AND `surface_days` <= 365);
ALTER TABLE `disease_cases`
  ADD CONSTRAINT `disease_cases_times` CHECK (`contagious_from` <= `found_at`),
  ADD CONSTRAINT `disease_cases_withdrawn` CHECK ((`withdrawn_at` IS NULL) = (`withdraw_reason` IS NULL));

-- A start that each place checks and changes itself. The sources, and which numbers are our own choice, are in docs/ENGINE.md.
INSERT INTO `diseases` (`name_ar`, `name_en`, `spread`, `hidden_days`, `watch_days`, `surface_days`) VALUES
('الحصبة', 'Measles', 'AIR', 7, 21, 1),
('الجديري المائي', 'Chickenpox', 'AIR', 10, 21, 1),
('الدرن الرئوي', 'Pulmonary tuberculosis', 'AIR', 21, 70, 0),
('الإنفلونزا', 'Influenza', 'DROPLET', 1, 4, 3),
('كوفيد-19', 'COVID-19', 'AIR', 2, 7, 3),
('نوروفيروس', 'Norovirus', 'CONTACT', 1, 2, 60),
('المطثية العسيرة', 'Clostridioides difficile', 'CONTACT', 2, 28, 150),
('مكورات عنقودية مقاومة للميثيسيلين', 'MRSA', 'CONTACT', 2, 30, 210),
('راكدة مقاومة للمضادات', 'Resistant Acinetobacter', 'CONTACT', 2, 30, 150);
