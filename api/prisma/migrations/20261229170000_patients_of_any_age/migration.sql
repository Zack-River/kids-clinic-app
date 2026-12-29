-- The app serves patients of any age. Every row stays; only names change.
-- MySQL keeps the old names of links and indexes, so those are renamed too.

ALTER TABLE `children` DROP FOREIGN KEY `children_id_primary_guardian_id_fkey`;
ALTER TABLE `child_guardians` DROP FOREIGN KEY `child_guardians_child_id_fkey`;
ALTER TABLE `child_guardians` DROP FOREIGN KEY `child_guardians_guardian_id_fkey`;
ALTER TABLE `consents` DROP FOREIGN KEY `consents_child_id_guardian_id_fkey`;
ALTER TABLE `consents` DROP FOREIGN KEY `consents_attachment_id_child_id_fkey`;
ALTER TABLE `attachments` DROP FOREIGN KEY `attachments_child_id_fkey`;
ALTER TABLE `attachments` DROP FOREIGN KEY `attachments_visit_id_child_id_fkey`;
ALTER TABLE `visits` DROP FOREIGN KEY `visits_child_id_fkey`;
ALTER TABLE `visits` DROP FOREIGN KEY `visits_child_id_requested_by_id_fkey`;
ALTER TABLE `allergies` DROP FOREIGN KEY `allergies_child_id_fkey`;
ALTER TABLE `vaccinations` DROP FOREIGN KEY `vaccinations_child_id_fkey`;
ALTER TABLE `vaccinations` DROP FOREIGN KEY `vaccinations_visit_id_child_id_fkey`;
ALTER TABLE `messages` DROP FOREIGN KEY `messages_consent_id_child_id_guardian_id_fkey`;
ALTER TABLE `messages` DROP FOREIGN KEY `messages_visit_id_child_id_fkey`;

RENAME TABLE `children` TO `patients`, `child_guardians` TO `patient_guardians`;

ALTER TABLE `patient_guardians` RENAME COLUMN `child_id` TO `patient_id`;
ALTER TABLE `attachments` RENAME COLUMN `child_id` TO `patient_id`;
ALTER TABLE `consents` RENAME COLUMN `child_id` TO `patient_id`;
ALTER TABLE `vaccinations` RENAME COLUMN `child_id` TO `patient_id`;
ALTER TABLE `messages` RENAME COLUMN `child_id` TO `patient_id`;
ALTER TABLE `allergies` RENAME COLUMN `child_id` TO `patient_id`;
ALTER TABLE `visits` RENAME COLUMN `child_id` TO `patient_id`;

ALTER TABLE `patients` RENAME INDEX `children_search_name_idx` TO `patients_search_name_idx`;
ALTER TABLE `patients` RENAME INDEX `children_birth_date_idx` TO `patients_birth_date_idx`;
ALTER TABLE `patients` RENAME INDEX `children_id_primary_guardian_id_key` TO `patients_id_primary_guardian_id_key`;
ALTER TABLE `consents` RENAME INDEX `consents_child_id_purpose_withdrawn_at_idx` TO `consents_patient_id_purpose_withdrawn_at_idx`;
ALTER TABLE `consents` RENAME INDEX `consents_id_child_id_guardian_id_key` TO `consents_id_patient_id_guardian_id_key`;
ALTER TABLE `attachments` RENAME INDEX `attachments_child_id_kind_idx` TO `attachments_patient_id_kind_idx`;
ALTER TABLE `attachments` RENAME INDEX `attachments_id_child_id_key` TO `attachments_id_patient_id_key`;
ALTER TABLE `visits` RENAME INDEX `visits_child_id_starts_at_idx` TO `visits_patient_id_starts_at_idx`;
ALTER TABLE `visits` RENAME INDEX `visits_id_child_id_key` TO `visits_id_patient_id_key`;
ALTER TABLE `allergies` RENAME INDEX `allergies_child_id_ended_at_idx` TO `allergies_patient_id_ended_at_idx`;
ALTER TABLE `vaccinations` RENAME INDEX `vaccinations_child_id_vaccine_id_dose_number_key` TO `vaccinations_patient_id_vaccine_id_dose_number_key`;
ALTER TABLE `patient_guardians` RENAME INDEX `child_guardians_guardian_id_fkey` TO `patient_guardians_guardian_id_fkey`;
ALTER TABLE `consents` RENAME INDEX `consents_child_id_guardian_id_fkey` TO `consents_patient_id_guardian_id_fkey`;
ALTER TABLE `consents` RENAME INDEX `consents_attachment_id_child_id_fkey` TO `consents_attachment_id_patient_id_fkey`;
ALTER TABLE `attachments` RENAME INDEX `attachments_visit_id_child_id_fkey` TO `attachments_visit_id_patient_id_fkey`;
ALTER TABLE `visits` RENAME INDEX `visits_child_id_requested_by_id_fkey` TO `visits_patient_id_requested_by_id_fkey`;
ALTER TABLE `vaccinations` RENAME INDEX `vaccinations_visit_id_child_id_fkey` TO `vaccinations_visit_id_patient_id_fkey`;
ALTER TABLE `messages` RENAME INDEX `messages_consent_id_child_id_guardian_id_fkey` TO `messages_consent_id_patient_id_guardian_id_fkey`;
ALTER TABLE `messages` RENAME INDEX `messages_visit_id_child_id_fkey` TO `messages_visit_id_patient_id_fkey`;

ALTER TABLE `patients` ADD CONSTRAINT `patients_id_primary_guardian_id_fkey` FOREIGN KEY (`id`, `primary_guardian_id`) REFERENCES `patient_guardians`(`patient_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `patient_guardians` ADD CONSTRAINT `patient_guardians_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `patient_guardians` ADD CONSTRAINT `patient_guardians_guardian_id_fkey` FOREIGN KEY (`guardian_id`) REFERENCES `guardians`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `consents` ADD CONSTRAINT `consents_patient_id_guardian_id_fkey` FOREIGN KEY (`patient_id`, `guardian_id`) REFERENCES `patient_guardians`(`patient_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `consents` ADD CONSTRAINT `consents_attachment_id_patient_id_fkey` FOREIGN KEY (`attachment_id`, `patient_id`) REFERENCES `attachments`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_visit_id_patient_id_fkey` FOREIGN KEY (`visit_id`, `patient_id`) REFERENCES `visits`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `visits` ADD CONSTRAINT `visits_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `visits` ADD CONSTRAINT `visits_patient_id_requested_by_id_fkey` FOREIGN KEY (`patient_id`, `requested_by_id`) REFERENCES `patient_guardians`(`patient_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `allergies` ADD CONSTRAINT `allergies_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `vaccinations` ADD CONSTRAINT `vaccinations_visit_id_patient_id_fkey` FOREIGN KEY (`visit_id`, `patient_id`) REFERENCES `visits`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `messages` ADD CONSTRAINT `messages_consent_id_patient_id_guardian_id_fkey` FOREIGN KEY (`consent_id`, `patient_id`, `guardian_id`) REFERENCES `consents`(`id`, `patient_id`, `guardian_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `messages` ADD CONSTRAINT `messages_visit_id_patient_id_fkey` FOREIGN KEY (`visit_id`, `patient_id`) REFERENCES `visits`(`id`, `patient_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
