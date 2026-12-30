import { randomUUID } from 'node:crypto';
import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

/**
 * One family's visit through every part of the system, in order.
 * Each phase adds its step, so a later phase that breaks an earlier one fails here.
 */
describe('the whole story', () => {
  let clinic: TestClinic;
  let owner: Client;
  let reception: Client;
  let nurse: Client;
  let doctor: Client;
  let make: Make;
  let visitId: number;
  let patientId: number;
  let guardianId: number;

  beforeAll(async () => {
    clinic = await TestClinic.open();
  });
  afterAll(() => clinic.close());

  it('phase 1: the owner opens the clinic and adds a receptionist', async () => {
    owner = await clinic.as('OWNER');
    await owner.patch('/clinic/settings', { clinic_name: 'Story Clinic', visit_fee: 300 });
    const added = await owner.post('/staff', { role: 'RECEPTION', name: 'Story Desk', username: 'story.desk' });
    reception = clinic.visitor('10.9.0.1');
    await reception.post('/auth/sign-in', { username: 'story.desk', password: added.body.password });
    await reception.post('/auth/password', { current: added.body.password, next: 'orange river stone' });
    expect((await reception.get('/auth/me')).body).toMatchObject({ role: 'RECEPTION', mustChangePassword: false });
  });

  it('phase 2: reception registers a family with its consent, and the nurse notes an allergy', async () => {
    const guardian = { relationship: 'MOTHER', person: { fullName: 'Story Mother', phone: '01011112222' } };
    const patient = { fullName: 'Story Patient', birthDate: '2024-06-01', sex: 'FEMALE', guardian };
    patientId = (await reception.post('/patients', patient)).body.id;
    guardianId = (await reception.get(`/patients/${patientId}`)).body.guardians[0].id;
    for (const purpose of ['CARE_RECORD', 'REMINDERS']) {
      expect((await reception.post(`/patients/${patientId}/consents`, { guardianId, purpose })).status).toBe(201);
    }
    nurse = await clinic.as('NURSE');
    const { families } = (await nurse.get('/allergy-choices')).body;
    await nurse.post(`/patients/${patientId}/allergies`, {
      substance: 'Penicillin',
      familyId: families.find(({ name }: { name: string }) => name === 'penicillins').id,
    });
    expect((await owner.get(`/audit?type=Patient&id=${patientId}`)).body.length).toBeGreaterThan(4);
  });

  it('phase 3: the patient arrives, is measured and is called', async () => {
    make = new Make(clinic, reception);
    await make.emptyRoom();
    const visit = await reception.post('/visits/walk-in', { patientId, doctorId: make.doctorId });
    visitId = visit.body.id;
    expect(
      (await nurse.put(`/visits/${visitId}/measurement`, { weightKg: 12, heightCm: 86, temperatureC: 38.4 })).status,
    ).toBe(200);
    doctor = await clinic.as('DOCTOR');
    expect((await make.step(doctor, visitId, 'WITH_DOCTOR')).status).toBe(204);
    const board = (await clinic.visitor().get('/queue')).body;
    expect(board.now.map((row: { number: number }) => row.number)).toContain(visit.body.queueNumber);
  });

  it('phase 4: the doctor writes the note, is stopped twice, and prescribes safely', async () => {
    const note = await doctor.put(`/visits/${visitId}/consultation`, {
      symptoms: 'Fever',
      diagnoses: [{ label: 'Common cold' }],
    });
    const find = async (q: string) => (await doctor.get(`/medicines?q=${q}`)).body[0].id;
    const write = (item: object) =>
      doctor.post(`/consultations/${note.body.id}/prescriptions`, {
        items: [{ timesPerDay: 4, durationDays: 3, ...item }],
        allergiesConfirmed: true,
      });
    // The allergy came from the nurse in phase 2, and the weight in phase 3.
    const penicillin = { medicineId: await find('amoxi'), amountPerDose: 5, antibioticReason: 'x' };
    expect((await write(penicillin)).body.code).toBe('allergy_stop');
    const paracetamol = await find('Sample%20para');
    expect((await write({ medicineId: paracetamol, amountPerDose: 15 })).body.details.findings[0].code).toBe(
      'over_dose',
    );
    expect((await write({ medicineId: paracetamol, amountPerDose: 7.5 })).status).toBe(201);
    expect((await doctor.post(`/consultations/${note.body.id}/sign`, { version: 0 })).status).toBe(204);
    expect((await make.step(doctor, visitId, 'COMPLETED')).status).toBe(204);
    expect((await reception.get(`/patients/${patientId}/history`)).status).toBe(403);
  });

  it('phase 5: the nurse gives the missing vaccine and the weight shows on the chart', async () => {
    const find = async (path: string, name: string) =>
      (await nurse.get(path)).body.find((one: { name: string }) => one.name === name);
    const mmr = await find('/stock', 'MMR');
    const next = async () =>
      (await nurse.get(`/patients/${patientId}/vaccines`)).body.due.find(
        (one: { vaccineId: number }) => one.vaccineId === mmr.id,
      );
    expect(await next()).toMatchObject({ doseNumber: 1, state: 'late' });
    const given = await nurse.post(`/patients/${patientId}/vaccines`, {
      batchId: mmr.batches[0].id,
      doseNumber: 1,
      visitId,
    });
    expect(given.status).toBe(201);
    expect(await next()).toMatchObject({ doseNumber: 2, state: 'later' });
    expect((await find('/stock', 'MMR')).usable).toBe(mmr.usable - 1);
    const { charts } = (await doctor.get(`/patients/${patientId}/growth`)).body;
    expect(charts[0].points).toMatchObject([{ visitId, value: 12 }]);
  });

  it('phase 6: the family pays in two parts and the owner sees it', async () => {
    const before = (await owner.get('/reports/dashboard')).body.incomeToday;
    const pay = (amount: number) =>
      reception.post(`/visits/${visitId}/payments`, { amount, method: 'CASH', requestKey: randomUUID() });
    expect((await reception.get(`/visits/${visitId}/payments`)).body.fee).toBe(300); // Set by the owner in phase 1.
    await pay(200);
    expect((await pay(200)).body.code).toBe('more_than_left');
    const last = await pay(100);
    expect((await reception.get(`/payments/${last.body.id}/receipt`)).body).toMatchObject({
      paidSoFar: 300,
      clinic: { clinic_name: 'Story Clinic' },
    });
    expect((await owner.get('/reports/dashboard')).body.incomeToday).toBe(before + 300);
    expect((await doctor.get(`/visits/${visitId}/payments`)).status).toBe(403);
  });

  it('phase 7: the mother signs in, sees the visit and the vaccine, and asks for the next visit', async () => {
    const { code } = (await reception.post(`/guardians/${guardianId}/portal-code`)).body;
    const mother = clinic.visitor('10.9.0.2');
    expect((await mother.post('/portal/sign-in', { phone: '01011112222', code })).status).toBe(204);
    const page = (await mother.get(`/portal/patients/${patientId}`)).body;
    expect(page.visits).toMatchObject([{ id: visitId, status: 'COMPLETED' }]);
    expect(page.vaccines.given).toMatchObject([{ vaccine: 'MMR', doseNumber: 1 }]);
    expect(page.reminders.consent).toBeTruthy();
    const [startsAt] = await make.freeTimes(make.day(2));
    const asked = await mother.post('/portal/visits', { patientId, doctorId: make.doctorId, startsAt });
    expect((await make.step(reception, asked.body.id, 'SCHEDULED')).status).toBe(204);
    expect((await mother.get(`/patients/${patientId}`)).status).toBe(403);
  });
});
