/**
 * The selects that run most often, and the index each one must use.
 * Checked on a small clinic in phase 0 and on 100,000 patients in phase 9.
 */
export const frequent: { name: string; table: string; index: string; sql: string }[] = [
  {
    name: 'families waiting at the entrance',
    table: 'gate_calls',
    index: 'gate_calls_answered_at_created_at_idx',
    sql: 'SELECT * FROM gate_calls WHERE answered_at IS NULL ORDER BY created_at',
  },
  {
    name: "a doctor's day",
    table: 'visits',
    index: 'visits_doctor_id_starts_at_idx',
    sql: `SELECT * FROM visits WHERE doctor_id = 3 AND starts_at >= '2026-03-02' AND starts_at < '2026-03-03' ORDER BY starts_at`,
  },
  {
    name: "the clinic's day",
    table: 'visits',
    index: 'visits_starts_at_idx',
    sql: `SELECT * FROM visits WHERE starts_at >= '2026-03-02' AND starts_at < '2026-03-03' ORDER BY starts_at`,
  },
  {
    name: 'requests waiting for reception',
    table: 'visits',
    index: 'visits_status_starts_at_idx',
    sql: `SELECT * FROM visits WHERE status = 'REQUESTED' ORDER BY starts_at LIMIT 50`,
  },
  {
    name: "today's waiting room",
    table: 'visits',
    index: 'visits_queue_date_queue_number_key',
    sql: `SELECT * FROM visits WHERE queue_date = '2026-03-02' ORDER BY queue_number`,
  },
  {
    name: "a patient's visits",
    table: 'visits',
    index: 'visits_patient_id_starts_at_idx',
    sql: `SELECT * FROM visits WHERE patient_id = 1 ORDER BY starts_at DESC LIMIT 20`,
  },
  {
    name: 'a patient by name',
    table: 'patients',
    index: 'patients_search_name_idx',
    sql: `SELECT id FROM patients WHERE MATCH(search_name) AGAINST ('+ياسين*' IN BOOLEAN MODE) LIMIT 20`,
  },
  {
    name: 'a guardian by name',
    table: 'guardians',
    index: 'guardians_search_name_idx',
    sql: `SELECT id FROM guardians WHERE MATCH(search_name) AGAINST ('+هدي*' IN BOOLEAN MODE) LIMIT 20`,
  },
  {
    name: 'a guardian by phone',
    table: 'guardians',
    index: 'guardians_phone_key',
    sql: `SELECT id FROM guardians WHERE phone LIKE '+20100000001%'`,
  },
  {
    name: 'a guardian by second phone',
    table: 'guardians',
    index: 'guardians_second_phone_idx',
    sql: `SELECT id FROM guardians WHERE second_phone LIKE '+20100000001%'`,
  },
  {
    name: 'the patients of a guardian',
    table: 'patient_guardians',
    index: 'patient_guardians_guardian_id_fkey',
    sql: 'SELECT patient_id FROM patient_guardians WHERE guardian_id IN (1, 2, 3)',
  },
  {
    name: "a patient's vaccines",
    table: 'vaccinations',
    index: 'vaccinations_patient_id_vaccine_id_dose_number_key',
    sql: 'SELECT * FROM vaccinations WHERE patient_id = 1',
  },
  {
    name: 'doses left in a batch',
    table: 'stock_moves',
    index: 'stock_moves_batch_id_change_by_idx',
    sql: 'SELECT SUM(change_by) FROM stock_moves WHERE batch_id = 1',
  },
  {
    name: 'batches that expire soon',
    table: 'vaccine_batches',
    index: 'vaccine_batches_expires_on_idx',
    sql: `SELECT * FROM vaccine_batches WHERE expires_on < '2026-04-01'`,
  },
  {
    name: "the day's payments",
    table: 'payments',
    index: 'payments_paid_at_idx',
    sql: `SELECT * FROM payments WHERE paid_at >= '2026-03-02' AND paid_at < '2026-03-03'`,
  },
  {
    name: 'payments of a visit',
    table: 'payments',
    index: 'payments_visit_id_fkey',
    sql: 'SELECT SUM(amount) FROM payments WHERE visit_id = 1',
  },
  {
    name: "a patient's active allergies",
    table: 'allergies',
    index: 'allergies_patient_id_ended_at_idx',
    sql: 'SELECT * FROM allergies WHERE patient_id = 1 AND ended_at IS NULL',
  },
  {
    name: "a doctor's month of prescriptions",
    table: 'prescriptions',
    index: 'prescriptions_doctor_id_created_at_idx',
    sql: `SELECT * FROM prescriptions WHERE doctor_id = 3 AND created_at >= '2026-03-01' AND created_at < '2026-04-01'`,
  },
  {
    name: 'messages to send now',
    table: 'messages',
    index: 'messages_status_send_at_idx',
    sql: `SELECT * FROM messages WHERE status = 'WAITING' AND send_at <= NOW() ORDER BY send_at LIMIT 100`,
  },
  {
    name: 'the history of one file',
    table: 'audit_logs',
    index: 'audit_logs_subject_type_subject_id_idx',
    sql: `SELECT * FROM audit_logs WHERE subject_type = 'Patient' AND subject_id = 1 ORDER BY id DESC LIMIT 20`,
  },
  {
    name: 'what the staff did this month',
    table: 'audit_logs',
    index: 'audit_logs_created_at_idx',
    sql: `SELECT user_id, action, COUNT(*) FROM audit_logs WHERE created_at >= '2026-03-02' AND created_at < '2026-03-03' GROUP BY user_id, action`,
  },
  {
    name: 'illnesses of the last weeks',
    table: 'consultations',
    index: 'consultations_signed_at_idx',
    sql: `SELECT id FROM consultations WHERE signed_at >= '2026-03-02' AND signed_at < '2026-03-04'`,
  },
  {
    name: 'doses given in a month',
    table: 'vaccinations',
    index: 'vaccinations_given_on_idx',
    sql: `SELECT COUNT(*) FROM vaccinations WHERE given_on >= '2026-03-02' AND given_on < '2026-03-04'`,
  },
];
