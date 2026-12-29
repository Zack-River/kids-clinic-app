-- AlterTable
ALTER TABLE `visits` ADD COLUMN `is_walk_in` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `queue_days` (
    `day` DATE NOT NULL,
    `last_number` SMALLINT UNSIGNED NOT NULL,

    PRIMARY KEY (`day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
