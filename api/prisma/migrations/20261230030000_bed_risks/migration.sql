-- When a bed was last fully disinfected. It ends the warnings that earlier patients left on it.
ALTER TABLE `beds` ADD COLUMN `disinfected_at` DATETIME(0) NULL;

-- One place that says which beds may still carry a disease, so every page and every check agrees.
-- BED: an earlier patient could pass it on while lying there, and it may live on until `until`.
-- ROOM: someone in another bed of the room has it now.
CREATE SQL SECURITY INVOKER VIEW `bed_risks` AS
SELECT s.bed_id, 'BED' AS kind, c.id AS case_id, c.disease_id, c.admission_id,
  s.ends_at + INTERVAL d.surface_days DAY AS until
FROM disease_cases c
JOIN diseases d ON d.id = c.disease_id
JOIN bed_stays s ON s.admission_id = c.admission_id AND s.status = 'ENDED' AND s.ends_at >= c.contagious_from
JOIN beds b ON b.id = s.bed_id
WHERE c.withdrawn_at IS NULL AND (b.disinfected_at IS NULL OR b.disinfected_at < s.ends_at)
UNION ALL
SELECT other.id, 'ROOM', c.id, c.disease_id, c.admission_id, NULL
FROM bed_stays s
JOIN disease_cases c ON c.admission_id = s.admission_id AND c.withdrawn_at IS NULL
JOIN beds b ON b.id = s.bed_id
JOIN beds other ON other.room_id = b.room_id AND other.id <> b.id
WHERE s.status = 'OCCUPIED';
