-- CreateTable
CREATE TABLE `gates` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(60) NOT NULL,
    `key_hash` CHAR(64) NOT NULL,
    `opened_by_id` INTEGER UNSIGNED NOT NULL,
    `opened_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `seen_at` DATETIME(0) NULL,
    `closed_at` DATETIME(0) NULL,

    UNIQUE INDEX `gates_key_hash_key`(`key_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gate_calls` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `gate_id` INTEGER UNSIGNED NOT NULL,
    `kind` ENUM('NEW_FAMILY', 'HELP') NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `answered_at` DATETIME(0) NULL,
    `answered_by_id` INTEGER UNSIGNED NULL,

    INDEX `gate_calls_answered_at_created_at_idx`(`answered_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `gates` ADD CONSTRAINT `gates_opened_by_id_fkey` FOREIGN KEY (`opened_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `gate_calls` ADD CONSTRAINT `gate_calls_gate_id_fkey` FOREIGN KEY (`gate_id`) REFERENCES `gates`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `gate_calls` ADD CONSTRAINT `gate_calls_answered_by_id_fkey` FOREIGN KEY (`answered_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `gate_calls` ADD CONSTRAINT `gate_calls_answer` CHECK ((`answered_at` IS NULL) = (`answered_by_id` IS NULL));
