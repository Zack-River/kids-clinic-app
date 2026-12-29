-- DropIndex
DROP INDEX `children_search_name_idx` ON `children`;

-- DropIndex
DROP INDEX `guardians_search_name_idx` ON `guardians`;

-- DropIndex
DROP INDEX `ingredients_family_idx` ON `ingredients`;

-- AlterTable
ALTER TABLE `allergies` DROP COLUMN `drug_family`,
    ADD COLUMN `family_id` INTEGER UNSIGNED NULL;

-- AlterTable
ALTER TABLE `ingredients` DROP COLUMN `family`,
    ADD COLUMN `family_id` INTEGER UNSIGNED NULL;

-- CreateTable
CREATE TABLE `drug_families` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(60) NOT NULL,

    UNIQUE INDEX `drug_families_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE FULLTEXT INDEX `children_search_name_idx` ON `children`(`search_name`);

-- CreateIndex
CREATE INDEX `guardians_second_phone_idx` ON `guardians`(`second_phone`);

-- CreateIndex
CREATE FULLTEXT INDEX `guardians_search_name_idx` ON `guardians`(`search_name`);

-- CreateIndex
CREATE INDEX `stock_moves_batch_id_change_by_idx` ON `stock_moves`(`batch_id`, `change_by`);

-- CreateIndex
CREATE INDEX `vaccine_batches_expires_on_idx` ON `vaccine_batches`(`expires_on`);

-- CreateIndex
CREATE INDEX `visits_starts_at_idx` ON `visits`(`starts_at`);

-- AddForeignKey
ALTER TABLE `allergies` ADD CONSTRAINT `allergies_family_id_fkey` FOREIGN KEY (`family_id`) REFERENCES `drug_families`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ingredients` ADD CONSTRAINT `ingredients_family_id_fkey` FOREIGN KEY (`family_id`) REFERENCES `drug_families`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
