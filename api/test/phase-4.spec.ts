import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

describe('phase 4: medical notes and prescribing', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let nurse: Client;
  let doctor: Client;
  let owner: Client;
  let ids: Record<'paracetamol' | 'amoxicillin', number>;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor, owner] = [
      await clinic.as('RECEPTION'),
      await clinic.as('NURSE'),
      await clinic.as('DOCTOR'),
      await clinic.as('OWNER'),
    ];
    make = new Make(clinic, desk);
    const find = async (q: string) => (await doctor.get(`/medicines?q=${q}`)).body[0].id as number;
    ids = { paracetamol: await find('Sample para'), amoxicillin: await find('amoxi') };
  });
  afterAll(() => clinic.close());

  /** A patient of 12 kg with the doctor, and an open note. */
  async function seen({ weightKg = 12 as number | null, reviewed = true, birthDate = '2024-01-15' } = {}) {
    await make.emptyRoom();
    const waiting = await make.waiting({ birthDate });
    if (weightKg) await nurse.put(`/visits/${waiting.visitId}/measurement`, { weightKg });
    if (reviewed) await nurse.post(`/patients/${waiting.patientId}/allergies/reviewed`);
    await make.step(doctor, waiting.visitId, 'WITH_DOCTOR');
    const note = await doctor.put(`/visits/${waiting.visitId}/consultation`, {
      symptoms: 'Fever',
      diagnoses: [{ label: 'Common cold' }],
    });
    expect(note.status).toBe(200);
    return { ...waiting, noteId: note.body.id as number };
  }
  // 24 mg in each ml. For 12 kg, 7.5 ml four times a day is 60 mg/kg/day.
  const usual = (over: object = {}) => ({
    medicineId: ids.paracetamol,
    amountPerDose: 7.5,
    timesPerDay: 4,
    durationDays: 3,
    ...over,
  });
  const prescribe = (noteId: number, items: object[], over: object = {}) =>
    doctor.post(`/consultations/${noteId}/prescriptions`, { items, ...over });

  it('P4-01 closes a signed note, and adds later notes under it', async () => {
    const { visitId, noteId } = await seen();
    const save = (over: object) =>
      doctor.put(`/visits/${visitId}/consultation`, {
        symptoms: 'Fever, cough',
        diagnoses: [{ label: 'Flu' }],
        ...over,
      });
    expect((await save({})).status).toBe(409);
    expect((await save({ version: 0 })).body).toEqual({ id: noteId, version: 1 });
    expect((await doctor.post(`/consultations/${noteId}/addenda`, { note: 'x' })).body.code).toBe('not_signed');
    expect((await doctor.post(`/consultations/${noteId}/sign`, { version: 0 })).status).toBe(409);
    expect((await doctor.post(`/consultations/${noteId}/sign`, { version: 1 })).status).toBe(204);
    expect((await save({ version: 2 })).body.code).toBe('already_signed');
    expect(
      (await doctor.post(`/consultations/${noteId}/addenda`, { note: 'Called the family, better now' })).status,
    ).toBe(201);
    const { body } = await doctor.get(`/visits/${visitId}/consultation`);
    expect(body).toMatchObject({ symptoms: 'Fever, cough', addenda: [{ note: 'Called the family, better now' }] });
  });

  it('P4-01 needs the patient to be with the doctor, and a diagnosis to sign', async () => {
    const { visitId } = await make.waiting();
    expect((await doctor.put(`/visits/${visitId}/consultation`, { symptoms: 'x' })).body.code).toBe('not_with_doctor');
    const open = await seen();
    await doctor.put(`/visits/${open.visitId}/consultation`, { symptoms: 'x', version: 0 });
    expect((await doctor.post(`/consultations/${open.noteId}/sign`, { version: 1 })).body.code).toBe('needs_diagnosis');
  });

  it('P4-02 keeps notes and prescriptions to practitioners', async () => {
    const { visitId, patientId, noteId } = await seen();
    const { id } = (await prescribe(noteId, [usual()])).body;
    for (const role of ['RECEPTION', 'NURSE', 'MANAGER'] as const) {
      const client = await clinic.as(role);
      for (const path of [
        `/visits/${visitId}/consultation`,
        `/patients/${patientId}/history`,
        `/prescriptions/${id}`,
        `/consultations/${noteId}/prescriptions`,
      ]) {
        expect([role, path, (await client.get(path)).status]).toEqual([role, path, 403]);
      }
    }
    expect((await owner.get(`/visits/${visitId}/consultation`)).status).toBe(200); // This owner is a doctor.
    const first = await clinic.database.user.findFirstOrThrow({ where: { role: 'OWNER' } });
    await clinic.database.user.update({ where: { id: first.id }, data: { isPractitioner: false } });
    expect((await owner.get(`/visits/${visitId}/consultation`)).status).toBe(403);
    await clinic.database.user.update({ where: { id: first.id }, data: { isPractitioner: true } });
    expect((await owner.put(`/visits/${visitId}/consultation`, { version: 0 })).body.code).toBe('other_doctor');
    expect(JSON.stringify((await desk.get(`/visits/${visitId}`)).body)).not.toContain('Common cold');
  });

  it('P4-03 keeps several diagnoses in order, the first one main', async () => {
    const { visitId, patientId } = await seen();
    const diagnoses = [{ label: 'Otitis media', icdCode: 'H66' }, { label: 'Common cold' }];
    await doctor.put(`/visits/${visitId}/consultation`, { diagnoses, version: 0 });
    const [latest] = (await doctor.get(`/patients/${patientId}/history`)).body;
    expect(
      latest.diagnoses.map(({ position, label }: { position: number; label: string }) => [position, label]),
    ).toEqual([
      [1, 'Otitis media'],
      [2, 'Common cold'],
    ]);
    const twice = [{ label: 'Flu' }, { label: 'flu' }];
    expect((await doctor.put(`/visits/${visitId}/consultation`, { diagnoses: twice, version: 1 })).body.fields).toEqual(
      { diagnoses: 'repeated' },
    );
  });

  it('P4-05 asks for a reason past a warning, and logs it', async () => {
    const { noteId } = await seen();
    const tooMuch = usual({ amountPerDose: 12 });
    const checked = await doctor.post(`/consultations/${noteId}/prescriptions/check`, { items: [tooMuch] });
    expect(checked.body).toMatchObject({
      weightKg: 12,
      findings: [{ code: 'over_dose', value: 96, limit: 75, level: 'warn' }],
    });
    const refused = await prescribe(noteId, [usual(), tooMuch]);
    expect(refused.status).toBe(422);
    expect(refused.body.fields).toMatchObject({ 'items.1.overrideReason': 'needed' });
    expect(await clinic.database.prescription.count({ where: { consultationId: noteId } })).toBe(0);

    const saved = await prescribe(noteId, [{ ...tooMuch, overrideReason: 'Discussed with a specialist' }]);
    expect(saved.status).toBe(201);
    const log = (await owner.get(`/audit?type=Prescription&id=${saved.body.id}`)).body;
    expect(log[0]).toMatchObject({ action: 'warning_passed', newValues: { reasons: ['Discussed with a specialist'] } });
  });

  it('P4-06 stops a medicine from an allergic family, whatever reason is given', async () => {
    const { noteId, patientId } = await seen();
    const { families } = (await nurse.get('/allergy-choices')).body;
    const penicillins = families.find(({ name }: { name: string }) => name === 'penicillins').id;
    const allergy = await nurse.post(`/patients/${patientId}/allergies`, {
      substance: 'بنسلين',
      familyId: penicillins,
    });
    const line = {
      medicineId: ids.amoxicillin,
      amountPerDose: 8,
      timesPerDay: 3,
      durationDays: 7,
      antibioticReason: 'Otitis',
      overrideReason: 'please',
    };
    expect((await prescribe(noteId, [line])).body).toMatchObject({
      code: 'confirm_allergies',
      details: { allergies: ['بنسلين'] },
    });
    expect((await prescribe(noteId, [line], { allergiesConfirmed: true })).body.code).toBe('allergy_stop');
    expect((await prescribe(noteId, [usual()], { allergiesConfirmed: true })).status).toBe(201);
    await doctor.post(`/allergies/${allergy.body.id}/end`, { reason: 'Tested' });
    expect((await prescribe(noteId, [line])).status).toBe(201);
  });

  it('P4-07 waits for the allergy review', async () => {
    const { noteId, patientId } = await seen({ reviewed: false });
    expect((await prescribe(noteId, [usual()])).body.code).toBe('allergies_not_reviewed');
    await nurse.post(`/patients/${patientId}/allergies/reviewed`);
    expect((await prescribe(noteId, [usual()])).status).toBe(201);
  });

  it('P4-09 takes a medicine typed by hand, marked as not checked', async () => {
    const { noteId } = await seen();
    const typed = { medicineName: 'Saline spray', doseText: 'Two puffs', timesPerDay: 3, durationDays: 5 };
    const saved = await prescribe(noteId, [typed]);
    expect(saved.body.findings).toEqual([{ item: 0, level: 'note', code: 'not_in_list' }]);
    expect((await prescribe(noteId, [{ timesPerDay: 1, durationDays: 1 }])).body.fields).toEqual({
      'items.0.doseText': 'needed',
      'items.0.medicineName': 'needed',
    });
  });

  it('P4-09 uses a recent weight, and never an old one', async () => {
    const { visitId, patientId } = await seen();
    await make.step(doctor, visitId, 'COMPLETED');
    const again = async (daysAgo: number) => {
      const at = new Date(Date.now() - daysAgo * 86_400_000);
      await clinic.database.visit.update({ where: { id: visitId }, data: { startsAt: at } });
      const { body } = await desk.post('/visits/walk-in', { patientId, doctorId: make.doctorId });
      await make.step(doctor, body.id, 'WITH_DOCTOR');
      const note = await doctor.put(`/visits/${body.id}/consultation`, { symptoms: 'x' });
      const checked = await doctor.post(`/consultations/${note.body.id}/prescriptions/check`, { items: [usual()] });
      await make.step(doctor, body.id, 'COMPLETED');
      return checked.body;
    };
    expect(await again(10)).toMatchObject({ weightKg: 12, findings: [] });
    expect(await again(40)).toMatchObject({ weightKg: null, findings: [{ code: 'no_weight', level: 'warn' }] });
  });

  it('P4-10 fills a template by weight and still checks it', async () => {
    const { noteId } = await seen();
    const item = { medicineId: ids.paracetamol, amountPerKg: 0.625, timesPerDay: 4, durationDays: 3 };
    const { id } = (await doctor.post('/templates', { name: 'Fever', items: [item] })).body;
    const filled = (await doctor.post(`/consultations/${noteId}/templates/${id}`)).body;
    expect(filled).toMatchObject({ weightKg: 12, findings: [], items: [{ amountPerDose: 7.5 }] });
    expect((await prescribe(noteId, filled.items)).status).toBe(201);

    await doctor.put(`/templates/${id}`, { name: 'Fever', items: [{ ...item, amountPerKg: 2 }] });
    expect((await doctor.post(`/consultations/${noteId}/templates/${id}`)).body.findings[0].code).toBe('over_dose');
    expect((await doctor.post('/templates', { name: 'Bad', items: [{ ...item, amountPerDose: 5 }] })).status).toBe(422);

    const other = await seen({ weightKg: null });
    expect((await doctor.post(`/consultations/${other.noteId}/templates/${id}`)).body.code).toBe('no_weight');
    expect((await owner.get('/templates')).body).toEqual([]);
    expect((await owner.send('DELETE', `/templates/${id}`)).status).toBe(404);
    expect((await doctor.send('DELETE', `/templates/${id}`)).status).toBe(204);
  });

  it('P4-11 and P4-12 verifies a prescription by its code until it is cancelled', async () => {
    const { noteId, patientId } = await seen();
    const { id } = (await prescribe(noteId, [usual()])).body;
    const print = (await doctor.get(`/prescriptions/${id}/print`)).body;
    expect(print.picture).toMatch(/^data:image\/png/);
    expect(print.items[0]).toMatchObject({ medicineName: 'Sample paracetamol 120 mg / 5 ml', doseText: '7.5 ml' });
    const code = print.link.split('/').pop();
    const verify = async () => (await clinic.visitor().get(`/verify/${code}`)).body;
    expect(await verify()).toMatchObject({ state: 'valid', number: id, medicines: 1 });
    const patient = await clinic.database.patient.findUniqueOrThrow({ where: { id: patientId } });
    expect(JSON.stringify(await verify())).not.toMatch(new RegExp(`${patient.fullName}|paracetamol`));

    expect((await doctor.post(`/prescriptions/${id}/cancel`, { reason: 'Wrong patient', version: 5 })).status).toBe(
      409,
    );
    expect((await doctor.post(`/prescriptions/${id}/cancel`, { reason: 'Wrong patient', version: 0 })).status).toBe(
      204,
    );
    expect((await verify()).state).toBe('cancelled');
    expect((await doctor.post(`/prescriptions/${id}/dispense`, { version: 1 })).body.code).toBe('already_closed');
    expect((await doctor.get(`/prescriptions/${id}`)).body.items).toHaveLength(1);

    const second = (await prescribe(noteId, [usual()])).body.id;
    expect((await doctor.post(`/prescriptions/${second}/dispense`, { version: 0 })).status).toBe(204);
    expect((await clinic.visitor().get('/verify/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('P4-13 needs a reason for an antibiotic and shows each doctor their own rate', async () => {
    const { noteId } = await seen();
    const before = (await doctor.get('/my/antibiotic-rate')).body.at(-1);
    const line = { medicineId: ids.amoxicillin, amountPerDose: 8, timesPerDay: 3, durationDays: 7 };
    expect((await prescribe(noteId, [line])).body.fields).toEqual({ 'items.0.antibioticReason': 'needed' });
    await prescribe(noteId, [{ ...line, antibioticReason: 'Bacterial otitis media' }]);
    await prescribe(noteId, [usual()]);
    const after = (await doctor.get('/my/antibiotic-rate')).body.at(-1);
    expect([after.prescriptions - before.prescriptions, after.withAntibiotic - before.withAntibiotic]).toEqual([2, 1]);
    expect((await owner.get('/my/antibiotic-rate')).body.at(-1)).toMatchObject({ prescriptions: 0, withAntibiotic: 0 });
  });

  it('P4-14 ignores a dose rule until a doctor approves it', async () => {
    const { noteId } = await seen();
    const ingredient = await doctor.post('/ingredients', { name: 'Testamol', family: 'Test family' });
    const medicine = await doctor.post('/medicines', {
      name: 'Testamol',
      form: 'TABLET',
      route: 'ORAL',
      strengthLabel: '100 mg',
      perAmount: 1,
      ingredients: [{ ingredientId: ingredient.body.id, strengthMg: 100 }],
    });
    const items = [{ medicineId: medicine.body.id, amountPerDose: 5, timesPerDay: 2, durationDays: 1 }];
    const findings = async () =>
      (await doctor.post(`/consultations/${noteId}/prescriptions/check`, { items })).body.findings.map(
        ({ code }: { code: string }) => code,
      );
    const rule = {
      ingredientId: ingredient.body.id,
      route: 'ORAL',
      minAgeDays: 0,
      maxAgeDays: 5000,
      minMgKgDay: 5,
      maxMgKgDay: 10,
      maxMgDay: 2000,
      source: 'Test',
    };
    const { id } = (await doctor.post('/dose-rules', rule)).body;
    expect(await findings()).toEqual(['no_rule']);
    const manager = await clinic.as('MANAGER');
    expect((await manager.post(`/dose-rules/${id}/approve`)).status).toBe(403);
    expect((await doctor.post(`/dose-rules/${id}/approve`)).status).toBe(204);
    expect(await findings()).toEqual(['over_dose']);
    expect((await doctor.put(`/dose-rules/${id}`, { ...rule, maxMgKgDay: 100 })).status).toBe(204);
    expect(await findings()).toEqual(['no_rule']);
    expect((await doctor.post('/dose-rules', { ...rule, minAgeDays: 4000, maxAgeDays: 6000 })).body.fields).toEqual({
      minAgeDays: 'overlaps',
    });

    await manager.patch(`/medicines/${medicine.body.id}`, { isActive: false });
    expect((await prescribe(noteId, items)).body.fields).toEqual({ 'items.0.medicineId': 'not_available' });
  });

  /** A tablet of one new ingredient, and one line of it. */
  async function tablet(name: string, family?: string, over: object = {}) {
    const ingredient = (await doctor.post('/ingredients', { name, family })).body.id as number;
    const medicine = await doctor.post('/medicines', {
      name,
      form: 'TABLET',
      route: 'ORAL',
      strengthLabel: '10 mg',
      perAmount: 1,
      ingredients: [{ ingredientId: ingredient, strengthMg: 10 }],
    });
    const line = { medicineId: medicine.body.id as number, amountPerDose: 1, timesPerDay: 1, durationDays: 5, ...over };
    return { ingredient, line };
  }
  const risk = { riskAr: 'خطر', riskEn: 'A risk', source: 'Test' };
  const found = async (noteId: number, items: object[]) =>
    (await doctor.post(`/consultations/${noteId}/prescriptions/check`, { items })).body.findings
      .filter(({ code }: { code: string }) => !code.startsWith('no_'))
      .map(({ item, level, code, other }: Record<string, unknown>) => [item, level, code, other]);

  it('P4-15 P4-16 two medicines that harm together are found once a doctor approves the pair', async () => {
    const { noteId } = await seen();
    const [thinner, painkiller] = [await tablet('Thinnol'), await tablet('Painol', 'Test painkillers')];
    const items = [thinner.line, painkiller.line];
    const list = (await doctor.get('/ingredients')).body as { id: number; family: { id: number } | null }[];
    const familyId = list.find(({ id }) => id === painkiller.ingredient)!.family!.id;
    const pair = { one: { familyId }, two: { ingredientId: thinner.ingredient }, ...risk };
    const { id } = (await doctor.post('/medicine-pairs', pair)).body;
    expect(await found(noteId, items)).toEqual([]);
    const manager = await clinic.as('MANAGER');
    expect((await manager.post(`/medicine-pairs/${id}/approve`)).status).toBe(403);
    expect((await nurse.get('/medicine-pairs')).status).toBe(403);
    expect((await doctor.post(`/medicine-pairs/${id}/approve`)).status).toBe(204);
    expect(await found(noteId, items)).toEqual([[1, 'warn', 'together', 'thinnol']]);
    expect((await prescribe(noteId, items)).body.fields).toEqual({ 'items.1.overrideReason': 'needed' });

    const turned = { ...pair, one: pair.two, two: pair.one };
    expect((await doctor.post('/medicine-pairs', turned)).body.fields).toEqual({ two: 'repeated' });
    expect((await doctor.post('/medicine-pairs', { ...pair, one: pair.two })).body.fields).toEqual({ two: 'repeated' });
    expect((await doctor.post('/medicine-pairs', { ...pair, one: {} })).body.fields).toEqual({ one: 'choose_one' });

    expect((await doctor.put(`/medicine-pairs/${id}`, { ...pair, isForbidden: true })).status).toBe(204);
    expect(await found(noteId, items)).toEqual([]);
    await doctor.post(`/medicine-pairs/${id}/approve`);
    const forced = [thinner.line, { ...painkiller.line, overrideReason: 'please' }];
    expect((await prescribe(noteId, forced)).body.code).toBe('together_stop');
  });

  it('P4-17 what another doctor gave counts, until it is cancelled or long over', async () => {
    const { noteId, patientId } = await seen();
    const [first, second] = [await tablet('Lastol', undefined, { durationDays: 2 }), await tablet('Nextol')];
    const sides = { one: { ingredientId: first.ingredient }, two: { ingredientId: second.ingredient } };
    const { id } = (await doctor.post('/medicine-pairs', { ...sides, ...risk, isForbidden: true, daysAfter: 14 })).body;
    await doctor.post(`/medicine-pairs/${id}/approve`);
    const earlier = (await prescribe(noteId, [first.line])).body.id as number;

    await make.emptyRoom();
    const visit = await clinic.database.visit.findFirstOrThrow({ where: { patientId } });
    await make.step(doctor, visit.id, 'COMPLETED');
    const again = (await desk.post('/visits/walk-in', { patientId, doctorId: make.doctorId })).body.id;
    await make.step(doctor, again, 'WITH_DOCTOR');
    const note = (await doctor.put(`/visits/${again}/consultation`, { symptoms: 'x' })).body.id as number;
    const warned = [[0, 'warn', 'never_together', 'Lastol 10 mg']];
    expect(await found(note, [second.line])).toEqual(warned);

    const written = (daysAgo: number) =>
      clinic.database.prescription.update({
        where: { id: earlier },
        data: { createdAt: new Date(Date.now() - daysAgo * 86_400_000) },
      });
    await written(15);
    expect(await found(note, [second.line])).toEqual(warned);
    await written(17);
    expect(await found(note, [second.line])).toEqual([]);
    await written(0);
    expect((await prescribe(note, [{ ...second.line, overrideReason: 'They stopped it' }])).status).toBe(201);
    await doctor.post(`/prescriptions/${earlier}/cancel`, { reason: 'x', version: 0 });
    expect(await found(note, [second.line])).toEqual([[0, 'note', 'already_taking', 'Nextol 10 mg']]);
  });

  it('P4-18 one ingredient from two prescriptions is one daily dose', async () => {
    const { noteId } = await seen();
    expect((await prescribe(noteId, [usual()])).status).toBe(201);
    const { findings } = (await doctor.post(`/consultations/${noteId}/prescriptions/check`, { items: [usual()] })).body;
    expect(findings).toMatchObject([
      { item: 0, level: 'warn', code: 'over_dose', value: 120, limit: 75 },
      { item: 0, level: 'note', code: 'already_taking', other: 'Sample paracetamol 120 mg / 5 ml' },
    ]);
  });
});
