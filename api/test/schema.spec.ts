import { databaseAdapter } from '../src/database/client.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * What the database itself refuses, whatever the code above it does.
 * Every rule is tried twice on the invented clinic: once with a row it must
 * take, once with one it must not. Nothing is kept.
 */
const db = new PrismaClient({
  adapter: databaseAdapter(process.env.DATABASE_URL!),
});
afterAll(() => db.$disconnect());

class Undo extends Error {}

async function run(...statements: string[]): Promise<string> {
  try {
    await db.$transaction(async (tx) => {
      for (const sql of statements) await tx.$executeRawUnsafe(sql);
      throw new Undo();
    });
  } catch (error) {
    if (error instanceof Undo) return 'accepted';
    return String((error as Error).message);
  }
  return 'accepted';
}

// Seeded ids: patients 1 and 2 are siblings with guardian 1; patient 3 has guardian 2.
// Users: 1 owner, 3 doctor, 4 nurse, 5 reception. Visit 1 is finished, 2 is booked, 3 requested.
const visit = (values: string) =>
  `INSERT INTO visits (patient_id, doctor_id, starts_at, ends_at, updated_at, ${values}`;
const at = "3, '2030-01-01 10:00', '2030-01-01 10:20', NOW()";
const payment = (values: string) =>
  `INSERT INTO payments (visit_id, amount, method, request_key, reverses_id, taken_by_id) VALUES (${values}, 5)`;
const dose = (values: string) =>
  `INSERT INTO vaccinations (patient_id, vaccine_id, dose_number, given_on, given_elsewhere, batch_id, given_by_id, recorded_by_id, voided_at, void_reason) VALUES (${values})`;
const message = (values: string) =>
  `INSERT INTO messages (patient_id, guardian_id, consent_id, visit_id, schedule_id, channel, template, send_at, dedupe_key) VALUES (${values})`;
const item = (values: string) =>
  `INSERT INTO prescription_items (prescription_id, position, medicine_name, dose_text, times_per_day, duration_days) VALUES (1, ${values})`;
const template = "INSERT INTO prescription_templates (id, doctor_id, name, updated_at) VALUES (900, 3, 'cold', NOW())";
const templateItem = (amounts: string) =>
  `INSERT INTO prescription_template_items (template_id, position, medicine_id, times_per_day, duration_days, amount_per_dose, amount_per_kg) VALUES (900, 1, 1, 3, 3, ${amounts})`;
const rule = (values: string) =>
  `INSERT INTO dose_rules (ingredient_id, route, min_age_days, max_age_days, min_mg_kg_day, max_mg_kg_day, max_mg_day, source, approved_at, approved_by_id) VALUES (1, 'RECTAL', ${values})`;
const pair = (values: string) =>
  `INSERT INTO medicine_pairs (pair_key, risk_ar, risk_en, source, ingredient_id, family_id, other_ingredient_id, other_family_id, days_after, approved_at, approved_by_id) VALUES ('test', 'x', 'x', 's', ${values})`;
const schedule = (values: string) =>
  `INSERT INTO vaccine_schedule (vaccine_id, dose_number, due_age_days, min_age_days, is_compulsory, source, valid_from, approved_at, approved_by_id) VALUES (${values})`;

// A ward with one bed and patient 1 in a stay, kept in variables of the connection.
const add = (sql: string, name: string) => [`INSERT INTO ${sql}`, `SET @${name} = LAST_INSERT_ID()`];
const ward = [
  ...add("departments (name_ar, name_en, kind) VALUES ('ق', 'Test ward', 'WARD')", 'd'),
  ...add("rooms (department_id, name) VALUES (@d, 'T1')", 'r'),
  ...add("beds (room_id, label) VALUES (@r, '1')", 'b'),
];
const stay = (values: string) =>
  `INSERT INTO admissions (patient_id, department_id, doctor_id, reason, created_by_id, expected_from, expected_to, status, open_patient_id, admitted_at, ended_at, outcome) VALUES (1, @d, 3, 'x', 5, '2030-01-01', ${values})`;
const open = [...ward, stay("'2030-01-03', 'ADMITTED', 1, NOW(), NULL, NULL"), 'SET @a = LAST_INSERT_ID()'];
const bedStay = (values: string) =>
  `INSERT INTO bed_stays (admission_id, bed_id, night_price, placed_by_id, starts_at, ends_at, status, occupied_bed_id, open_admission_id) VALUES (@a, @b, 0, 5, '2030-01-01', ${values})`;
const disease = (values: string) =>
  `INSERT INTO disease_cases (admission_id, disease_id, recorded_by_id, contagious_from, found_at, withdrawn_at, withdraw_reason) VALUES (@a, 1, 3, ${values})`;
const signs = (place: string, oxygen = 98) =>
  `INSERT INTO vital_signs (admission_id, emergency_id, oxygen, respiration, systolic, pulse, temperature_c, taken_by_id) VALUES (${place}, ${oxygen}, 16, 120, 80, 37, 4)`;
const theatre = (hours: string) =>
  `theatres (department_id, name, open_minute, close_minute) VALUES (@d, 'T', ${hours})`;
const procedure = (minutes: number) =>
  `procedures (department_id, name_ar, name_en, minutes, price) VALUES (@d, 'ع', 'Test', ${minutes}, 10)`;
const surgery = (values: string) =>
  `INSERT INTO surgeries (patient_id, procedure_id, surgeon_id, minutes, price, wanted_by, created_by_id, status, theatre_id, starts_at, ends_at, cancel_reason) VALUES (1, @p, 3, 30, 10, '2030-01-01', 3, ${values})`;
const operating = [...ward, ...add(theatre('480, 960'), 't'), ...add(procedure(30), 'p')];
const urgent = (values: string) =>
  `INSERT INTO emergency_cases (known_as, complaint, created_by_id, status, level, closed_at, outcome) VALUES ('x', 'x', 5, ${values})`;
const test = add("test_types (name_ar, name_en, price) VALUES ('ف', 'Test', 10)", 'y');
const order = (values: string) =>
  `INSERT INTO test_orders (patient_id, test_type_id, price, ordered_by_id, status, done_at, done_by_id) VALUES (1, @y, 10, 3, ${values})`;
const insurer = add("insurers (name) VALUES ('Test')", 'i');
const policy = (values: string) =>
  `INSERT INTO policies (patient_id, insurer_id, member_number, ends_on, percent, bill_limit) VALUES (1, @i, 'x', '2030-01-01', ${values})`;
const bill = (values: string) =>
  `INSERT INTO bills (patient_id, created_by_id, total, insurer_share) VALUES (1, 5, ${values})`;
const order2 = (values: string) =>
  `INSERT INTO ward_medicines (admission_id, medicine_id, ordered_by_id, starts_at, ends_at, amount_per_dose, every_hours, stopped_at, stop_reason) VALUES (@a, 1, 3, '2030-01-01', '2030-01-02', ${values})`;
const given = [...open, order2('1, 6, NULL, NULL'), 'SET @m = LAST_INSERT_ID()'];
const field = (limits: string) =>
  `custom_fields (place, name_ar, name_en, kind, minimum, maximum) VALUES ('PATIENT', 'س', 'Test', 'NUMBER', ${limits})`;

const rules: [rule: string, takes: string | string[], refuses: string | string[], because: RegExp][] = [
  // Families
  [
    'a primary guardian must be linked to the patient',
    'UPDATE patients SET primary_guardian_id = 1 WHERE id = 1',
    'UPDATE patients SET primary_guardian_id = 2 WHERE id = 1',
    /foreign key/i,
  ],
  [
    'only a linked guardian can consent',
    "INSERT INTO consents (patient_id, guardian_id, purpose, wording_version, given_at) VALUES (3, 2, 'REMINDERS', 'v', NOW())",
    "INSERT INTO consents (patient_id, guardian_id, purpose, wording_version, given_at) VALUES (3, 1, 'REMINDERS', 'v', NOW())",
    /foreign key/i,
  ],
  [
    'consent cannot be withdrawn before it was given',
    'UPDATE consents SET withdrawn_at = given_at WHERE id = 1',
    "UPDATE consents SET withdrawn_at = '2000-01-01' WHERE id = 1",
    /consents_order/,
  ],
  [
    'two guardians cannot share a sign-in phone',
    "UPDATE guardians SET phone = '+201' WHERE id = 1",
    'UPDATE guardians SET phone = (SELECT p FROM (SELECT phone p FROM guardians WHERE id = 2) x) WHERE id = 1',
    /unique|duplicate/i,
  ],
  [
    'a patient with a history cannot be deleted',
    "INSERT INTO patients (full_name, search_name, birth_date, sex, updated_at) VALUES ('x', 'x', '2025-01-01', 'MALE', NOW())",
    'DELETE FROM patients WHERE id = 1',
    /foreign key/i,
  ],

  // Staff and hours
  [
    'working hours must end after they start',
    'INSERT INTO doctor_hours (doctor_id, weekday, start_minute, end_minute) VALUES (3, 4, 600, 900)',
    'INSERT INTO doctor_hours (doctor_id, weekday, start_minute, end_minute) VALUES (3, 4, 900, 600)',
    /doctor_hours_valid/,
  ],
  [
    'time off must end after it starts',
    "INSERT INTO doctor_absences (doctor_id, starts_on, ends_on) VALUES (3, '2030-01-01', '2030-01-01')",
    "INSERT INTO doctor_absences (doctor_id, starts_on, ends_on) VALUES (3, '2030-01-02', '2030-01-01')",
    /doctor_absences_order/,
  ],

  // Visits
  [
    'a visit must end after it starts',
    visit(`created_by_id) VALUES (1, ${at}, 5)`),
    visit("created_by_id) VALUES (1, 3, '2030-01-01 10:20', '2030-01-01 10:00', NOW(), 5)"),
    /visits_time_order/,
  ],
  [
    'a visit fee cannot be negative',
    visit(`created_by_id, fee) VALUES (1, ${at}, 5, 0)`),
    visit(`created_by_id, fee) VALUES (1, ${at}, 5, -1)`),
    /visits_fee/,
  ],
  [
    'a visit comes from staff or a guardian, never both',
    visit(`requested_by_id) VALUES (1, ${at}, 1)`),
    visit(`requested_by_id, created_by_id) VALUES (1, ${at}, 1, 5)`),
    /visits_one_origin/,
  ],
  [
    "a guardian cannot book for another family's patient",
    visit(`requested_by_id) VALUES (3, ${at}, 2)`),
    visit(`requested_by_id) VALUES (3, ${at}, 1)`),
    /foreign key/i,
  ],
  [
    'a queue number is given once a day',
    visit(`created_by_id, queue_date, queue_number) VALUES (1, ${at}, 5, '2030-01-01', 1)`),
    [
      visit(`created_by_id, queue_date, queue_number) VALUES (1, ${at}, 5, '2030-01-01', 1)`),
      visit(`created_by_id, queue_date, queue_number) VALUES (2, ${at}, 5, '2030-01-01', 1)`),
    ],
    /unique|duplicate/i,
  ],
  [
    'a queue number needs its day',
    "UPDATE visits SET queue_date = '2030-01-01', queue_number = 9 WHERE id = 2",
    'UPDATE visits SET queue_number = 9 WHERE id = 2',
    /visits_queue_pair/,
  ],
  [
    'a cancelled visit needs its time',
    "UPDATE visits SET status = 'CANCELLED', cancelled_at = NOW() WHERE id = 2",
    "UPDATE visits SET status = 'CANCELLED' WHERE id = 2",
    /visits_cancelled/,
  ],
  [
    'a finished visit needs its time',
    "UPDATE visits SET status = 'COMPLETED', completed_at = NOW() WHERE id = 2",
    "UPDATE visits SET status = 'COMPLETED' WHERE id = 2",
    /visits_completed/,
  ],

  // Measurements
  [
    'a slipped decimal point is caught',
    'UPDATE measurements SET weight_kg = 25.5 WHERE id = 1',
    'UPDATE measurements SET temperature_c = 3.8 WHERE id = 1',
    /measurements_range/,
  ],
  [
    'an empty measurement is refused',
    'UPDATE measurements SET height_cm = NULL WHERE id = 1',
    'UPDATE measurements SET weight_kg = NULL, height_cm = NULL, temperature_c = NULL WHERE id = 1',
    /measurements_not_empty/,
  ],

  // Money
  [
    'a double click is one payment',
    payment("2, 10, 'CASH', 'k1', NULL"),
    [payment("2, 10, 'CASH', 'k1', NULL"), payment("2, 10, 'CASH', 'k1', NULL")],
    /unique|duplicate/i,
  ],
  [
    'only a refund can be negative',
    payment("1, -250, 'CASH', 'k2', 1"),
    payment("1, -250, 'CASH', 'k2', NULL"),
    /payments_sign/,
  ],
  [
    'a refund belongs to the same visit',
    payment("1, -250, 'CASH', 'k3', 1"),
    payment("2, -250, 'CASH', 'k3', 1"),
    /foreign key/i,
  ],
  [
    'a payment is refunded once',
    payment("1, -100, 'CASH', 'k4', 1"),
    [payment("1, -100, 'CASH', 'k4', 1"), payment("1, -100, 'CASH', 'k5', 1")],
    /unique|duplicate/i,
  ],
  [
    'a removed expense keeps who and why',
    "UPDATE ledger_entries SET voided_at = NOW(), voided_by_id = 1, void_reason = 'typo' WHERE id = 1",
    'UPDATE ledger_entries SET voided_at = NOW() WHERE id = 1',
    /ledger_entries_void/,
  ],
  [
    'an expense must be above zero',
    'UPDATE ledger_entries SET amount = 1 WHERE id = 1',
    'UPDATE ledger_entries SET amount = 0 WHERE id = 1',
    /ledger_entries_amount/,
  ],

  [
    'a call from the entrance is answered by someone',
    [
      "INSERT INTO gates (name, key_hash, opened_by_id) VALUES ('a', 'a', 1)",
      'INSERT INTO gate_calls (gate_id, kind, answered_at, answered_by_id) VALUES (LAST_INSERT_ID(), "HELP", NOW(), 1)',
    ],
    [
      "INSERT INTO gates (name, key_hash, opened_by_id) VALUES ('a', 'a', 1)",
      'INSERT INTO gate_calls (gate_id, kind, answered_at) VALUES (LAST_INSERT_ID(), "HELP", NOW())',
    ],
    /gate_calls_answer/,
  ],

  // Care
  [
    'a visit has one consultation',
    'INSERT INTO consultations (visit_id, doctor_id, updated_at) VALUES (2, 3, NOW())',
    'INSERT INTO consultations (visit_id, doctor_id, updated_at) VALUES (1, 3, NOW())',
    /unique|duplicate/i,
  ],
  [
    'a consultation has one main diagnosis',
    "INSERT INTO diagnoses (consultation_id, position, label) VALUES (1, 2, 'b')",
    "INSERT INTO diagnoses (consultation_id, position, label) VALUES (1, 1, 'b')",
    /unique|duplicate/i,
  ],
  [
    'diagnosis positions start at one',
    'UPDATE diagnoses SET position = 3 WHERE id = 1',
    'UPDATE diagnoses SET position = 0 WHERE id = 1',
    /diagnoses_position/,
  ],
  [
    'an ended allergy needs a reason',
    "UPDATE allergies SET ended_at = NOW(), ended_reason = 'tested' WHERE id = 1",
    'UPDATE allergies SET ended_at = NOW() WHERE id = 1',
    /allergies_end/,
  ],

  // Prescribing
  [
    'the same tablet is listed once',
    "INSERT INTO medicines (name, form, route, strength_label) VALUES ('T', 'TABLET', 'ORAL', '250 mg')",
    [
      "INSERT INTO medicines (name, form, route, strength_label) VALUES ('T', 'TABLET', 'ORAL', '250 mg')",
      "INSERT INTO medicines (name, form, route, strength_label) VALUES ('T', 'TABLET', 'ORAL', '250 mg')",
    ],
    /unique|duplicate/i,
  ],
  [
    'a medicine strength is per some amount',
    'UPDATE medicines SET per_amount = 1 WHERE id = 1',
    'UPDATE medicines SET per_amount = 0 WHERE id = 1',
    /medicines_amount/,
  ],
  [
    'an ingredient strength is above zero',
    'UPDATE medicine_ingredients SET strength_mg = 1',
    'UPDATE medicine_ingredients SET strength_mg = 0',
    /medicine_ingredients_strength/,
  ],
  [
    'a dose range is the right way round',
    rule("0, 100, 10, 20, 500, 's', NULL, NULL"),
    rule("0, 100, 20, 10, 500, 's', NULL, NULL"),
    /dose_rules_range/,
  ],
  [
    'an approved dose rule names its doctor',
    rule("0, 100, 10, 20, 500, 's', NOW(), 3"),
    rule("0, 100, 10, 20, 500, 's', NOW(), NULL"),
    /dose_rules_approval/,
  ],
  [
    'each side of a pair is one ingredient or one family',
    pair('1, NULL, NULL, 1, 0, NULL, NULL'),
    pair('1, 1, NULL, 1, 0, NULL, NULL'),
    /medicine_pairs_sides/,
  ],
  [
    'an approved pair names its doctor',
    pair('1, NULL, NULL, 1, 0, NOW(), 3'),
    pair('1, NULL, NULL, 1, 0, NOW(), NULL'),
    /medicine_pairs_approval/,
  ],
  [
    'a pair reaches 90 days at most',
    pair('1, NULL, NULL, 1, 90, NULL, NULL'),
    pair('1, NULL, NULL, 1, 91, NULL, NULL'),
    /medicine_pairs_days/,
  ],
  [
    'a cancelled prescription needs a reason',
    "UPDATE prescriptions SET cancelled_at = NOW(), cancel_reason = 'x' WHERE id = 1",
    'UPDATE prescriptions SET cancelled_at = NOW() WHERE id = 1',
    /prescriptions_cancel/,
  ],
  [
    'a prescription is given out or cancelled, not both',
    'UPDATE prescriptions SET dispensed_at = NOW() WHERE id = 1',
    "UPDATE prescriptions SET dispensed_at = NOW(), cancelled_at = NOW(), cancel_reason = 'x' WHERE id = 1",
    /prescriptions_one_end/,
  ],
  [
    'a medicine is taken at least once a day',
    item("2, 'a', 'b', 1, 1"),
    item("2, 'a', 'b', 0, 1"),
    /prescription_items_dose/,
  ],
  [
    'a template dose is fixed or per kg, never both',
    [template, templateItem('NULL, 0.5')],
    [template, templateItem('5, 0.5')],
    /template_items_one_amount/,
  ],
  [
    'a template dose is above zero',
    [template, templateItem('5, NULL')],
    [template, templateItem('0, NULL')],
    /template_items_dose/,
  ],

  // Vaccines
  [
    'a vaccine is never due before its earliest age',
    schedule("1, 2, 60, 42, 1, 's', '2025-01-01', NULL, NULL"),
    schedule("1, 2, 42, 60, 1, 's', '2025-01-01', NULL, NULL"),
    /vaccine_schedule_ages/,
  ],
  [
    'an approved schedule names its doctor',
    schedule("1, 2, 60, 42, 1, 's', '2025-01-01', NOW(), 3"),
    schedule("1, 2, 60, 42, 1, 's', '2025-01-01', NOW(), NULL"),
    /vaccine_schedule_approval/,
  ],
  [
    'a dose is recorded once',
    dose("4, 5, 2, '2026-01-01', 1, NULL, NULL, 5, NULL, NULL"),
    dose("4, 5, 1, '2026-01-01', 1, NULL, NULL, 5, NULL, NULL"),
    /unique|duplicate/i,
  ],
  [
    'a dose uses a batch of its own vaccine',
    dose("1, 5, 1, '2026-01-01', 0, 1, 4, 4, NULL, NULL"),
    dose("1, 1, 1, '2026-01-01', 0, 1, 4, 4, NULL, NULL"),
    /foreign key/i,
  ],
  [
    'a dose given here names its batch and nurse',
    dose("1, 5, 1, '2026-01-01', 0, 1, 4, 4, NULL, NULL"),
    dose("1, 5, 1, '2026-01-01', 0, NULL, NULL, 4, NULL, NULL"),
    /vaccinations_origin/,
  ],
  [
    'a voided dose frees its number and says why',
    [
      "UPDATE vaccinations SET dose_number = NULL, voided_at = NOW(), void_reason = 'wrong patient' WHERE id = 1",
      dose("4, 5, 1, '2026-01-01', 1, NULL, NULL, 5, NULL, NULL"),
    ],
    "UPDATE vaccinations SET voided_at = NOW(), void_reason = 'wrong patient' WHERE id = 1",
    /vaccinations_void/,
  ],
  [
    'stock given out is counted down',
    "INSERT INTO stock_moves (batch_id, change_by, reason, user_id) VALUES (1, -2, 'WASTED', 4)",
    "INSERT INTO stock_moves (batch_id, change_by, reason, user_id) VALUES (1, 2, 'WASTED', 4)",
    /stock_moves_sign/,
  ],
  [
    'one dose leaves stock once',
    "INSERT INTO stock_moves (batch_id, change_by, reason, vaccination_id, user_id) VALUES (1, 1, 'RETURNED', 1, 4)",
    "INSERT INTO stock_moves (batch_id, change_by, reason, vaccination_id, user_id) VALUES (1, -1, 'GIVEN', 1, 4)",
    /unique|duplicate/i,
  ],
  [
    'a given dose names the vaccination',
    "INSERT INTO stock_moves (batch_id, change_by, reason, user_id) VALUES (1, -1, 'EXPIRED', 4)",
    "INSERT INTO stock_moves (batch_id, change_by, reason, user_id) VALUES (1, -1, 'GIVEN', 4)",
    /stock_moves_dose/,
  ],

  // Reminders. Consent 6 is guardian 2 for patient 3, reminders.
  [
    'a reminder needs the consent of that guardian for that patient',
    message("3, 2, 6, 2, NULL, 'SMS', 't', NOW(), 'm1'"),
    message("3, 2, 1, 2, NULL, 'SMS', 't', NOW(), 'm1'"),
    /foreign key/i,
  ],
  [
    "a reminder cannot carry another patient's visit",
    message("3, 2, 6, 2, NULL, 'SMS', 't', NOW(), 'm2'"),
    message("3, 2, 6, 1, NULL, 'SMS', 't', NOW(), 'm2'"),
    /foreign key/i,
  ],
  [
    'a reminder is about one thing',
    message("3, 2, 6, NULL, 1, 'SMS', 't', NOW(), 'm3'"),
    message("3, 2, 6, 2, 1, 'SMS', 't', NOW(), 'm3'"),
    /messages_one_subject/,
  ],
  [
    'the same reminder is never sent twice',
    message("3, 2, 6, 2, NULL, 'SMS', 't', NOW(), 'm4'"),
    message(
      "3, 2, 6, 2, NULL, 'SMS', 't', NOW(), (SELECT dedupe_key FROM (SELECT dedupe_key FROM messages LIMIT 1) AS sent)",
    ),
    /unique|duplicate/i,
  ],
  // Made to fit any clinic
  [
    'a service has a sensible price and length',
    "INSERT INTO services (name_ar, name_en, price, minutes) VALUES ('x', 'x', 0, 20)",
    "INSERT INTO services (name_ar, name_en, price, minutes) VALUES ('x', 'x', 0, 1)",
    /services_valid/,
  ],
  [
    'the limits of a question are in order',
    `INSERT INTO ${field('1, 2')}`,
    `INSERT INTO ${field('2, 1')}`,
    /custom_fields_limits/,
  ],
  [
    'an answer belongs to exactly one thing',
    [
      ...add(field('1, 2'), 'f'),
      "INSERT INTO custom_answers (field_id, patient_id, value, saved_by_id) VALUES (@f, 1, '1', 3)",
    ],
    [
      ...add(field('1, 2'), 'f'),
      "INSERT INTO custom_answers (field_id, patient_id, visit_id, value, saved_by_id) VALUES (@f, 1, 1, '1', 3)",
    ],
    /custom_answers_one_subject/,
  ],
  // Beds
  [
    'a room has no negative price',
    [...ward, 'UPDATE rooms SET night_price = 5 WHERE id = @r'],
    [...ward, 'UPDATE rooms SET night_price = -5 WHERE id = @r'],
    /rooms_price/,
  ],
  [
    'an open stay holds its patient',
    open,
    [...ward, stay("'2030-01-03', 'ADMITTED', NULL, NOW(), NULL, NULL")],
    /admissions_open/,
  ],
  [
    'nobody has two open stays',
    open,
    [...open, stay("'2030-01-03', 'WAITING', 1, NULL, NULL, NULL")],
    /open_patient_id/,
  ],
  [
    'a stay that ended says how',
    [...ward, stay("'2030-01-03', 'DISCHARGED', NULL, NOW(), NOW(), 'HOME'")],
    [...ward, stay("'2030-01-03', 'DISCHARGED', NULL, NOW(), NOW(), NULL")],
    /admissions_steps/,
  ],
  [
    'a stay ends after it begins',
    open,
    [...ward, stay("'2029-01-03', 'ADMITTED', 1, NOW(), NULL, NULL")],
    /admissions_expected/,
  ],
  [
    'a bed in use is held',
    [...open, bedStay("'2030-01-02', 'OCCUPIED', @b, @a")],
    [...open, bedStay("'2030-01-02', 'OCCUPIED', NULL, @a")],
    /bed_stays_occupied/,
  ],
  [
    'a bed holds one patient',
    [...open, bedStay("'2030-01-02', 'OCCUPIED', @b, @a")],
    [
      ...open,
      bedStay("'2030-01-02', 'OCCUPIED', @b, @a"),
      stay("'2030-01-03', 'ADMITTED', 1, NOW(), NULL, NULL")
        .replace('(1, @d', '(3, @d')
        .replace("'ADMITTED', 1", "'ADMITTED', 3"),
      'SET @a = LAST_INSERT_ID()',
      bedStay("'2030-01-02', 'OCCUPIED', @b, @a"),
    ],
    /occupied_bed_id/,
  ],
  [
    'a kept bed is held',
    [...open, bedStay("'2030-01-02', 'RESERVED', NULL, @a")],
    [...open, bedStay("'2030-01-02', 'RESERVED', NULL, NULL")],
    /bed_stays_open/,
  ],
  [
    'time in a bed runs forward',
    [...open, bedStay("'2030-01-02', 'ENDED', NULL, NULL")],
    [...open, bedStay("'2029-01-02', 'ENDED', NULL, NULL")],
    /bed_stays_order/,
  ],
  [
    'a disease is followed for a possible number of days',
    'UPDATE diseases SET watch_days = 10 WHERE id = 1',
    'UPDATE diseases SET watch_days = 0 WHERE id = 1',
    /diseases_days/,
  ],
  [
    'a disease is found after it could spread',
    [...open, disease("'2030-01-01', '2030-01-02', NULL, NULL")],
    [...open, disease("'2030-01-03', '2030-01-02', NULL, NULL")],
    /disease_cases_times/,
  ],
  [
    'a disease is taken back with a reason',
    [...open, disease("'2030-01-01', '2030-01-02', NOW(), 'x'")],
    [...open, disease("'2030-01-01', '2030-01-02', NOW(), NULL")],
    /disease_cases_withdrawn/,
  ],
  ['signs belong to one place', [...open, signs('@a, NULL')], signs('NULL, NULL'), /vital_signs_one_place/],
  ['signs are possible numbers', [...open, signs('@a, NULL')], [...open, signs('@a, NULL', 120)], /vital_signs_range/],
  [
    'a ward note is never changed',
    [...open, "INSERT INTO ward_notes (admission_id, author_id, note) VALUES (@a, 3, 'x')"],
    [
      ...open,
      "INSERT INTO ward_notes (admission_id, author_id, note) VALUES (@a, 3, 'x')",
      "UPDATE ward_notes SET note = 'y'",
    ],
    /append only/,
  ],
  [
    'a ward note is never removed',
    [...open, "INSERT INTO ward_notes (admission_id, author_id, note) VALUES (@a, 3, 'x')"],
    [...open, "INSERT INTO ward_notes (admission_id, author_id, note) VALUES (@a, 3, 'x')", 'DELETE FROM ward_notes'],
    /append only/,
  ],
  ['a ward medicine has an amount and a rhythm', given, [...open, order2('0, 6, NULL, NULL')], /ward_medicines_dose/],
  [
    'a stopped medicine says why',
    [...open, order2("1, 6, NOW(), 'x'")],
    [...open, order2('1, 6, NOW(), NULL')],
    /ward_medicines_stop/,
  ],
  [
    'a dose not given says why',
    [
      ...given,
      "INSERT INTO ward_doses (ward_medicine_id, due_at, state, done_by_id) VALUES (@m, '2030-01-01', 'GIVEN', 4)",
    ],
    [
      ...given,
      "INSERT INTO ward_doses (ward_medicine_id, due_at, state, done_by_id) VALUES (@m, '2030-01-01', 'HELD', 4)",
    ],
    /ward_doses_reason/,
  ],
  // Surgery
  [
    'a theatre opens before it closes',
    [...ward, `INSERT INTO ${theatre('480, 960')}`],
    [...ward, `INSERT INTO ${theatre('960, 480')}`],
    /theatres_hours/,
  ],
  [
    'a procedure has a sensible length',
    [...ward, `INSERT INTO ${procedure(30)}`],
    [...ward, `INSERT INTO ${procedure(1)}`],
    /procedures_valid/,
  ],
  [
    'a surgery has a theatre and a time, or neither',
    [...operating, surgery("'SCHEDULED', @t, '2030-01-01 08:00', '2030-01-01 08:30', NULL")],
    [...operating, surgery("'REQUESTED', @t, NULL, NULL, NULL")],
    /surgeries_place/,
  ],
  [
    'a booked surgery has a theatre',
    [...operating, surgery("'REQUESTED', NULL, NULL, NULL, NULL")],
    [...operating, surgery("'SCHEDULED', NULL, NULL, NULL, NULL")],
    /surgeries_status/,
  ],
  [
    'a cancelled surgery says why',
    [...operating, surgery("'CANCELLED', NULL, NULL, NULL, 'x'")],
    [...operating, surgery("'CANCELLED', NULL, NULL, NULL, NULL")],
    /surgeries_cancel/,
  ],
  // Emergency, tests, bills
  [
    'who waits in emergency has a level',
    urgent("'WAITING', 3, NULL, NULL"),
    urgent("'WAITING', NULL, NULL, NULL"),
    /emergency_cases_level/,
  ],
  [
    'a closed case says how it ended',
    urgent("'CLOSED', 3, NOW(), 'HOME'"),
    urgent("'CLOSED', 3, NOW(), NULL"),
    /emergency_cases_closed/,
  ],
  [
    'the limits of a test are in order',
    "INSERT INTO test_types (name_ar, name_en, price, low, high) VALUES ('x', 'x', 1, 1, 2)",
    "INSERT INTO test_types (name_ar, name_en, price, low, high) VALUES ('x', 'x', 1, 2, 1)",
    /test_types_limits/,
  ],
  [
    'a finished test says who did it',
    [...test, order("'DONE', NOW(), 4")],
    [...test, order("'DONE', NOW(), NULL")],
    /test_orders_done/,
  ],
  [
    'an insurer pays between nothing and all',
    [...insurer, policy('80, NULL')],
    [...insurer, policy('101, NULL')],
    /policies_percent/,
  ],
  ['an insurer never pays more than the bill', bill('100, 80'), bill('100, 101'), /bills_share/],
  [
    'a bill line has a quantity',
    [bill('0, 0'), "INSERT INTO bill_lines (bill_id, kind, title, price) VALUES (LAST_INSERT_ID(), 'OTHER', 'x', 1)"],
    [
      bill('0, 0'),
      "INSERT INTO bill_lines (bill_id, kind, title, price, quantity) VALUES (LAST_INSERT_ID(), 'OTHER', 'x', 1, 0)",
    ],
    /bill_lines_valid/,
  ],
  [
    'a payment is for a visit or a bill, never both',
    [
      bill('0, 0'),
      "INSERT INTO payments (bill_id, amount, method, request_key, taken_by_id) VALUES (LAST_INSERT_ID(), 5, 'CASH', UUID(), 5)",
    ],
    [
      bill('0, 0'),
      "INSERT INTO payments (visit_id, bill_id, amount, method, request_key, taken_by_id) VALUES (1, LAST_INSERT_ID(), 5, 'CASH', UUID(), 5)",
    ],
    /payments_one_subject/,
  ],
];

describe('P0-03 the database', () => {
  it.each(rules)('%s', async (_, takes, refuses, because) => {
    expect(await run(...[takes].flat())).toBe('accepted');
    expect(await run(...[refuses].flat())).toMatch(because);
  });

  it.each(['payments', 'audit_logs', 'stock_moves'])('never changes or removes a row of %s', async (table) => {
    expect(await run(`UPDATE ${table} SET id = id + 1000`)).toMatch(/append only/);
    expect(await run(`DELETE FROM ${table}`)).toMatch(/append only/);
  });

  it('tests every check it has', async () => {
    const found = await db.$queryRaw<{ name: string }[]>`
      SELECT constraint_name AS name FROM information_schema.table_constraints
      WHERE table_schema = DATABASE() AND constraint_type = 'CHECK'`;
    const tested = rules.map(([, , , because]) => because.source);
    expect(found.map(({ name }) => name).filter((name) => !tested.includes(name))).toEqual([]);
  });

  it('refuses, and never cascades, on every link', async () => {
    const loose = await db.$queryRaw<unknown[]>`
      SELECT constraint_name FROM information_schema.referential_constraints
      WHERE constraint_schema = DATABASE() AND (delete_rule NOT IN ('RESTRICT', 'NO ACTION') OR update_rule NOT IN ('RESTRICT', 'NO ACTION'))`;
    expect(loose).toEqual([]);
  });
});
