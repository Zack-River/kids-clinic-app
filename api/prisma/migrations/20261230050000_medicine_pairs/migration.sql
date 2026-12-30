-- Medicines that harm together. Each side is one ingredient or a whole family.
CREATE TABLE `medicine_pairs` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `pair_key` VARCHAR(30) NOT NULL,
    `ingredient_id` INTEGER UNSIGNED NULL,
    `family_id` INTEGER UNSIGNED NULL,
    `other_ingredient_id` INTEGER UNSIGNED NULL,
    `other_family_id` INTEGER UNSIGNED NULL,
    `is_forbidden` BOOLEAN NOT NULL DEFAULT false,
    `days_after` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `risk_ar` VARCHAR(150) NOT NULL,
    `risk_en` VARCHAR(150) NOT NULL,
    `source` VARCHAR(255) NOT NULL,
    `approved_by_id` INTEGER UNSIGNED NULL,
    `approved_at` DATETIME(0) NULL,

    UNIQUE INDEX `medicine_pairs_pair_key_key`(`pair_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `medicine_pairs` ADD CONSTRAINT `medicine_pairs_ingredient_id_fkey` FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `medicine_pairs` ADD CONSTRAINT `medicine_pairs_family_id_fkey` FOREIGN KEY (`family_id`) REFERENCES `drug_families`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `medicine_pairs` ADD CONSTRAINT `medicine_pairs_other_ingredient_id_fkey` FOREIGN KEY (`other_ingredient_id`) REFERENCES `ingredients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `medicine_pairs` ADD CONSTRAINT `medicine_pairs_other_family_id_fkey` FOREIGN KEY (`other_family_id`) REFERENCES `drug_families`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `medicine_pairs` ADD CONSTRAINT `medicine_pairs_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `medicine_pairs`
  ADD CONSTRAINT `medicine_pairs_sides` CHECK ((`ingredient_id` IS NULL) <> (`family_id` IS NULL) AND (`other_ingredient_id` IS NULL) <> (`other_family_id` IS NULL)),
  ADD CONSTRAINT `medicine_pairs_days` CHECK (`days_after` <= 90),
  ADD CONSTRAINT `medicine_pairs_approval` CHECK ((`approved_at` IS NULL) = (`approved_by_id` IS NULL));
