-- Measured with 330,000 visits. The first two hold everything that a report reads, so it never opens the rows.
-- They replace the shorter index with the same start, which would only slow down writing.
CREATE INDEX `visits_starts_at_status_checked_in_at_called_at_idx` ON `visits`(`starts_at`, `status`, `checked_in_at`, `called_at`);
DROP INDEX `visits_starts_at_idx` ON `visits`;
CREATE INDEX `payments_paid_at_amount_idx` ON `payments`(`paid_at`, `amount`);
DROP INDEX `payments_paid_at_idx` ON `payments`;
-- Who is in bed now. Without it every stay of every year was read for each map.
CREATE INDEX `bed_stays_status_starts_at_idx` ON `bed_stays`(`status`, `starts_at`);
