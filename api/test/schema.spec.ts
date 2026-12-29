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
const schedule = (values: string) =>
  `INSERT INTO vaccine_schedule (vaccine_id, dose_number, due_age_days, min_age_days, is_compulsory, source, valid_from, approved_at, approved_by_id) VALUES (${values})`;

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
