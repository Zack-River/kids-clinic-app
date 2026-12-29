-- A clinic with 100,000 invented patients and 300,000 visits, for measuring speed.
-- Used by scripts/production.mjs on its own throwaway database. Expects staff 1 to 4.
SET SESSION cte_max_recursion_depth = 400000;
CREATE TEMPORARY TABLE n (i INT UNSIGNED PRIMARY KEY)
  WITH RECURSIVE s (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 300000) SELECT i FROM s;

INSERT INTO guardians (full_name, search_name, phone, updated_at)
SELECT name, name, CONCAT('+2010', LPAD(i, 8, '0')), NOW() FROM (
  SELECT i, CONCAT(
    ELT(1 + i % 20, 'هدي', 'مني', 'ساره', 'دينا', 'ريهام', 'غاده', 'شيماء', 'نجلاء', 'رانيا', 'امل', 'حنان', 'سحر', 'عبير', 'ايمان', 'منال', 'وفاء', 'سميه', 'هاله', 'نهي', 'داليا'), ' ',
    ELT(1 + (i DIV 20) % 25, 'احمد', 'محمود', 'حسن', 'السيد', 'كريم', 'فؤاد', 'نبيل', 'لطفي', 'شوقي', 'زكي', 'صبري', 'رشدي', 'حسين', 'عادل', 'سعيد', 'جمال', 'طارق', 'هشام', 'مجدي', 'رضا', 'فتحي', 'سمير', 'عمر', 'خالد', 'ناصر')) AS name
  FROM n WHERE i <= 100000) names;

INSERT INTO patients (full_name, search_name, birth_date, sex, allergies_reviewed_at, updated_at)
SELECT name, name, CURDATE() - INTERVAL (i % 5000) DAY, IF(i % 2, 'MALE', 'FEMALE'), NOW(), NOW() FROM (
  SELECT i, CONCAT(
    ELT(1 + i % 24, 'ياسين', 'ليان', 'مريم', 'ادم', 'جني', 'عمر', 'سيف', 'ملك', 'يوسف', 'فريده', 'حمزه', 'تالا', 'مالك', 'لارا', 'زين', 'سما', 'نوح', 'حلا', 'اياد', 'روان', 'طارق', 'نور', 'سليم', 'جودي'), ' ',
    ELT(1 + (i DIV 24) % 25, 'احمد', 'محمود', 'حسن', 'السيد', 'كريم', 'فؤاد', 'نبيل', 'لطفي', 'شوقي', 'زكي', 'صبري', 'رشدي', 'حسين', 'عادل', 'سعيد', 'جمال', 'طارق', 'هشام', 'مجدي', 'رضا', 'فتحي', 'سمير', 'عمر', 'خالد', 'ناصر'), ' ',
    ELT(1 + (i DIV 600) % 20, 'منصور', 'شريف', 'عثمان', 'يونس', 'غانم', 'بدر', 'سالم', 'راشد', 'فهمي', 'حلمي', 'عزت', 'وهبه', 'شاكر', 'رمزي', 'كامل', 'توفيق', 'عبدالله', 'ابراهيم', 'مصطفي', 'علي')) AS name
  FROM n WHERE i <= 100000) names;

INSERT INTO patient_guardians SELECT i, i, 'MOTHER', 1 FROM n WHERE i <= 100000;
UPDATE patients SET primary_guardian_id = id;

INSERT INTO visits (patient_id, doctor_id, status, starts_at, ends_at, fee, queue_date, queue_number, checked_in_at, called_at,
  completed_at, cancelled_at, cancelled_by_id, cancel_reason, created_by_id, requested_by_id, created_at, updated_at)
SELECT patient, IF(i % 2, 1, 3), status, start, start + INTERVAL 15 MINUTE, 250,
  IF(status = 'COMPLETED', DATE(start), NULL), IF(status = 'COMPLETED', 1 + i DIV 500, NULL),
  IF(status = 'COMPLETED', start - INTERVAL 5 MINUTE, NULL), IF(status = 'COMPLETED', start + INTERVAL 5 MINUTE, NULL),
  IF(status = 'COMPLETED', start + INTERVAL 15 MINUTE, NULL), IF(status = 'CANCELLED', start - INTERVAL 1 DAY, NULL),
  IF(status = 'CANCELLED', 1, NULL), IF(status = 'CANCELLED', 'test', NULL),
  IF(status = 'REQUESTED', NULL, 1), IF(status = 'REQUESTED', patient, NULL), start - INTERVAL 7 DAY, NOW()
FROM (SELECT i, (i - 1) % 100000 + 1 AS patient,
  TIMESTAMP('2025-06-01 06:00') + INTERVAL i % 500 DAY + INTERVAL i DIV 500 MINUTE AS start,
  CASE WHEN i % 5000 = 1 THEN 'REQUESTED' WHEN i % 15 = 0 THEN 'CANCELLED' ELSE 'COMPLETED' END AS status FROM n) v;

INSERT INTO payments (visit_id, amount, method, request_key, taken_by_id, paid_at)
SELECT id, 250, 'CASH', UUID(), 1, starts_at + INTERVAL 20 MINUTE FROM visits WHERE status = 'COMPLETED';
INSERT INTO consultations (visit_id, doctor_id, symptoms, signed_at, created_at, updated_at)
SELECT id, doctor_id, 'test', completed_at, starts_at, NOW() FROM visits WHERE status = 'COMPLETED' AND id <= 120000;
INSERT INTO prescriptions (consultation_id, doctor_id, verify_code, created_at, updated_at)
SELECT id, doctor_id, UUID(), created_at, NOW() FROM consultations;
INSERT INTO allergies (patient_id, substance, recorded_by_id) SELECT i, 'test', 3 FROM n WHERE i <= 100000 AND i % 5 = 1;

INSERT INTO vaccines (name) VALUES ('Test A'), ('Test B'), ('Test C'), ('Test D'), ('Test E');
INSERT INTO vaccine_schedule (vaccine_id, dose_number, due_age_days, min_age_days, is_compulsory, source, valid_from, approved_at, approved_by_id)
SELECT id, 1, id * 60, id * 60, 1, 'test', '2020-01-01', NOW(), 3 FROM vaccines;
INSERT INTO vaccine_batches (vaccine_id, batch_number, expires_on)
SELECT 1 + (i - 1) % 5, CONCAT('T', i), DATE('2026-01-01') + INTERVAL i * 5 DAY FROM n WHERE i <= 400;
INSERT INTO stock_moves (batch_id, change_by, reason, user_id) SELECT id, 5000, 'RECEIVED', 4 FROM vaccine_batches;
INSERT INTO vaccinations (patient_id, vaccine_id, dose_number, given_on, batch_id, given_by_id, recorded_by_id)
SELECT (i - 1) % 100000 + 1, v, 1, CURDATE() - INTERVAL i % 900 DAY, v + 5 * (i % 80), 4, 4
FROM (SELECT i, 1 + (i - 1) DIV 100000 AS v FROM n) d WHERE i % 50 <> 0;
INSERT INTO stock_moves (batch_id, change_by, reason, vaccination_id, user_id) SELECT batch_id, -1, 'GIVEN', id, 4 FROM vaccinations;

INSERT INTO consents (patient_id, guardian_id, purpose, wording_version, given_at)
SELECT i, i, 'REMINDERS', '1', '2025-01-01' FROM n WHERE i <= 100000;
INSERT INTO messages (patient_id, guardian_id, consent_id, visit_id, channel, template, send_at, status, sent_at, dedupe_key)
SELECT c.patient_id, c.guardian_id, c.id, c.patient_id, 'SMS', 'visit_tomorrow', '2026-01-01' + INTERVAL c.id MINUTE,
  IF(c.id % 1000 = 0, 'WAITING', 'SENT'), IF(c.id % 1000 = 0, NULL, '2026-01-01'), CONCAT('test:', c.id)
FROM consents c WHERE c.id <= 60000;
INSERT INTO audit_logs (user_id, actor_name, action, subject_type, subject_id)
SELECT 1, 'test', 'opened', 'Patient', (i - 1) % 100000 + 1 FROM n;
-- The last weeks, with a weight and a diagnosis for each visit, for the early warnings and the predictions.
INSERT INTO visits (patient_id, doctor_id, status, starts_at, ends_at, fee, queue_date, queue_number, checked_in_at, called_at,
  completed_at, created_by_id, created_at, updated_at)
SELECT i, IF(i % 2, 1, 3), 'COMPLETED', start, start + INTERVAL 15 MINUTE, 250, DATE(start), 1001 + i DIV 60,
  start - INTERVAL 5 MINUTE, start + INTERVAL 5 MINUTE, start + INTERVAL 15 MINUTE, 1, start - INTERVAL 7 DAY, NOW()
FROM (SELECT i, TIMESTAMP(CURDATE(), '06:00') - INTERVAL 1 + i % 60 DAY + INTERVAL i DIV 60 MINUTE AS start FROM n WHERE i <= 30000) v;
INSERT INTO measurements (visit_id, weight_kg, height_cm, taken_by_id, taken_at)
SELECT id, 5 + patient_id % 5000 / 200 + id % 7 / 10, 55 + patient_id % 5000 / 45, 4, starts_at
FROM visits WHERE status = 'COMPLETED' AND patient_id <= 30000;
INSERT INTO consultations (visit_id, doctor_id, symptoms, signed_at, created_at, updated_at)
SELECT id, doctor_id, 'test', completed_at, starts_at, NOW() FROM visits WHERE id > 300000;
INSERT INTO diagnoses (consultation_id, position, label)
SELECT id, 1, CONCAT('Illness ', id % 200) FROM consultations;
INSERT INTO queue_days SELECT DATE('2025-06-01') + INTERVAL i - 1 DAY, 601 FROM n WHERE i <= 500;

ANALYZE TABLE guardians, patients, patient_guardians, visits, payments, consultations, prescriptions, allergies,
  vaccine_batches, stock_moves, vaccinations, consents, messages, audit_logs, measurements, diagnoses;
