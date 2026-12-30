import { randomUUID } from 'node:crypto';
import { type Client, TestClinic } from './client.js';
import { refill } from './database.setup.js';
import { Make } from './make.js';

const day = 86_400_000;

describe('phase 15: emergency, tests and bills', () => {
  let clinic: TestClinic;
  let make: Make;
  let [owner, desk, nurse, doctor]: Client[] = [];
  let [ward, potassium, scan]: number[] = [];
  const signs = { respiration: 16, oxygen: 98, systolic: 120, pulse: 75, temperatureC: 37 };
  const bad = { ...signs, respiration: 27, oxygen: 88, pulse: 135 };

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [owner, desk, nurse, doctor] = [
      await clinic.as('OWNER'),
      await clinic.as('RECEPTION'),
      await clinic.as('NURSE'),
      await clinic.as('DOCTOR'),
    ];
    make = new Make(clinic, desk);
    await make.open();
    await owner.patch('/clinic/settings', { patients: 'EVERYONE' });
    ward = await make.line('departments', { nameAr: 'باطنة', nameEn: 'Ward C', kind: 'WARD' });
    potassium = await make.line('tests', {
      nameAr: 'بوتاسيوم',
      nameEn: 'Potassium X',
      unit: 'mmol/L',
      low: 3.5,
      high: 5.1,
      criticalLow: 2.8,
      criticalHigh: 6.2,
      price: 70,
    });
    scan = await make.line('tests', { nameAr: 'أشعة', nameEn: 'X-ray X', kind: 'IMAGING', price: 200 });
  });
  afterAll(async () => {
    await clinic.close();
    await refill(process.env.DATABASE_URL!);
  });

  const versionOf = async (table: 'emergencyCase' | 'testOrder' | 'bill' | 'admission', id: number): Promise<number> =>
    (await (clinic.database[table] as typeof clinic.database.bill).findUniqueOrThrow({ where: { id } })).version;
  const urgent = async (client: Client, id: number, what: string, body: object = {}) =>
    client.post(`/emergency/${id}/${what}`, { ...body, version: await versionOf('emergencyCase', id) });

  it('P15-01 someone unknown is cared for, named, and sent to a ward in one step', async () => {
    expect((await desk.post('/emergency', { complaint: 'ألم' })).body.fields).toEqual({ knownAs: 'needed' });
    const { id } = (await desk.post('/emergency', { knownAs: 'رجل، حوالي ٤٠', complaint: 'ألم في الصدر' })).body;
    expect((await urgent(nurse, id, 'triage', { level: 2, signs: bad })).body.advised).toBeLessThanOrEqual(2);
    expect((await urgent(nurse, id, 'take')).status).toBe(403);
    expect((await urgent(doctor, id, 'take')).status).toBe(204);
    const bed = { departmentId: ward, days: 3 };
    expect((await urgent(doctor, id, 'close', { outcome: 'ADMITTED' })).status).toBe(422);
    expect((await urgent(doctor, id, 'close', { outcome: 'ADMITTED', bed })).body.code).toBe('who_is_it');
    const { id: patientId } = await make.adult();
    expect((await urgent(desk, id, 'identify', { patientId })).status).toBe(204);
    const { admissionId } = (await urgent(doctor, id, 'close', { outcome: 'ADMITTED', bed })).body;
    expect((await desk.get('/admissions?status=WAITING')).body).toMatchObject([
      { id: admissionId, kind: 'EMERGENCY', patient: { id: patientId } },
    ]);
    expect((await urgent(doctor, id, 'close', { outcome: 'HOME' })).body.code).toBe('wrong_step');
  });

  it('P15-02 P15-03 the most urgent stand first, and a lower level needs a reason', async () => {
    const arrive = async (name: string) => (await desk.post('/emergency', { knownAs: name, complaint: 'x' })).body.id;
    const [calm, serious, fresh] = [await arrive('أ'), await arrive('ب'), await arrive('ج')];
    await urgent(nurse, calm, 'triage', { level: 5, signs });
    const low = await urgent(nurse, serious, 'triage', { level: 4, signs: bad });
    expect(low.body.fields).toEqual({ reason: 'needed' });
    expect((await urgent(nurse, serious, 'triage', { level: 2, signs: bad })).status).toBe(200);
    const board = async () => (await nurse.get('/emergency')).body.waiting.map(({ id }: { id: number }) => id);
    expect((await board())[0]).toBe(serious);
    // The calm one has waited far past the limit, so they pass the one who just came.
    await clinic.database.emergencyCase.update({
      where: { id: calm },
      data: { arrivedAt: new Date(Date.now() - 3 * 3_600_000) },
    });
    expect(await board()).toEqual([serious, calm, fresh]);
    const justCame = new Date(Math.ceil(Date.now() / 1000) * 1000 + 1000);
    await clinic.database.emergencyCase.update({ where: { id: fresh }, data: { arrivedAt: justCame } });
    const { waiting } = (await nurse.get('/emergency')).body;
    expect(waiting.find(({ id }: { id: number }) => id === fresh).waited).toBe(0);
    expect((await urgent(nurse, fresh, 'triage', { level: 5, signs: bad, reason: 'قياس خاطئ' })).status).toBe(200);
    expect((await nurse.get('/emergency/quality')).status).toBe(200);
  });

  const order = async (patientId: number, testTypeIds: number[], over: object = {}): Promise<number[]> =>
    (await doctor.post('/tests', { patientId, testTypeIds, ...over })).body.ids;
  const result = async (id: number, body: object) =>
    nurse.put(`/tests/${id}/result`, { ...body, version: await versionOf('testOrder', id) });
  const read = async (id: number) => doctor.post(`/tests/${id}/read`, { version: await versionOf('testOrder', id) });

  it('P15-04 P15-05 a test runs to the doctor who reads it, and a corrected result is read again', async () => {
    const { id: patientId } = await make.adult();
    expect((await nurse.post('/tests', { patientId, testTypeIds: [potassium] })).status).toBe(403);
    const [blood, picture] = await order(patientId, [potassium, scan]);
    expect((await result(blood, { report: 'x' })).body.fields).toEqual({ value: 'needed' });
    expect((await result(picture, {})).body.fields).toEqual({ report: 'needed' });
    expect((await result(blood, { value: 6.5 })).status).toBe(204);
    await result(picture, { report: 'سليمة' });
    const unread = async () => (await doctor.get('/tests/unread')).body;
    expect((await unread())[0]).toMatchObject({ id: blood, flag: 'CRITICAL', value: 6.5 });
    expect((await read(blood)).status).toBe(204);
    expect((await unread()).map(({ id }: { id: number }) => id)).not.toContain(blood);
    await result(blood, { value: 4.2 });
    expect((await unread()).find(({ id }: { id: number }) => id === blood)).toMatchObject({
      flag: 'NORMAL',
      readAt: null,
    });
    expect((await desk.get('/tests')).status).toBe(403);
  });

  /** A finished stay of two nights, with a surgery and a test. */
  const stay = async () => {
    const { id: patientId } = await make.adult();
    const roomId = await make.line('rooms', { departmentId: ward, name: randomUUID().slice(0, 8), nightPrice: 500 });
    const bed = await clinic.database.bed.create({ data: { roomId, label: '1' } });
    const [expectedFrom, expectedTo] = [new Date().toISOString(), new Date(Date.now() + day).toISOString()];
    const { id } = (
      await desk.post('/admissions', {
        patientId,
        departmentId: ward,
        doctorId: 3,
        reason: 'x',
        expectedFrom,
        expectedTo,
      })
    ).body;
    await desk.post(`/admissions/${id}/admit`, { bedId: bed.id, version: 0 });
    const from = new Date(Date.now() - 2 * day);
    await clinic.database.admission.update({ where: { id }, data: { expectedFrom: from, admittedAt: from } });
    await clinic.database.bedStay.updateMany({ where: { admissionId: id }, data: { startsAt: from } });
    const [test] = await order(patientId, [potassium], { admissionId: id });
    await result(test, { value: 4 });
    return { id, patientId };
  };
  const leave = async (id: number) =>
    doctor.post(`/admissions/${id}/discharge`, {
      outcome: 'HOME',
      summary: 'x',
      version: await versionOf('admission', id),
    });
  const act = async (client: Client, id: number, what: string, body: object = {}) =>
    client.post(`/bills/${id}/${what}`, { ...body, version: await versionOf('bill', id) });
  const pay = (id: number, amount: number) =>
    desk.post(`/bills/${id}/payments`, { amount, method: 'CASH', requestKey: randomUUID() });

  it('P15-06 a bill gathers the stay, and charges nothing twice', async () => {
    const { id: admissionId, patientId } = await stay();
    const { id } = (await desk.post('/bills', { patientId, admissionId })).body;
    expect((await desk.post('/bills', { patientId, admissionId })).body.id).toBe(id);
    expect((await desk.get(`/bills/${id}`)).body).toMatchObject({
      total: 1070,
      lines: [{ kind: 'BED', quantity: 2 }, { kind: 'TEST' }],
    });
    const { id: lineId } = (await desk.post(`/bills/${id}/lines`, { title: 'مستلزمات', quantity: 2, price: 15 })).body;
    expect((await desk.get(`/bills/${id}`)).body.total).toBe(1100);
    expect((await desk.send('DELETE', `/bills/${id}/lines/${lineId}`)).status).toBe(204);
    expect((await act(desk, id, 'issue')).body.code).toBe('still_admitted');
    await leave(admissionId);
    const both = await Promise.all([act(desk, id, 'issue'), act(desk, id, 'issue')]);
    expect(both.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect((await desk.get(`/bills/${id}`)).body).toMatchObject({ status: 'ISSUED', total: 1070, left: 1070 });
    const other = (await desk.post('/bills', { patientId })).body.id;
    expect((await act(desk, other, 'issue')).body.code).toBe('nothing_to_pay');

    // Voided, its lines are free for a corrected bill.
    expect((await act(owner, id, 'void', { reason: 'خطأ' })).status).toBe(204);
    const corrected = (await desk.post('/bills', { patientId, admissionId })).body.id;
    expect((await desk.get(`/bills/${corrected}`)).body.total).toBe(1070);
  });

  it('P15-08 P15-09 the insurer pays its part, and the patient the rest in pieces', async () => {
    const { id: admissionId, patientId } = await stay();
    const insurerId = await make.line('insurers', { name: 'تأمين تجريبي' });
    const policy = {
      insurerId,
      memberNumber: 'M1',
      percent: 80,
      endsOn: new Date(Date.now() + 90 * day).toISOString().slice(0, 10),
    };
    const { id: policyId } = (await desk.post(`/patients/${patientId}/policies`, policy)).body;
    await leave(admissionId);
    const { id } = (await desk.post('/bills', { patientId, admissionId, policyId })).body;
    expect((await pay(id, 10)).status).toBe(409);
    await act(desk, id, 'issue');
    expect((await desk.get(`/bills/${id}`)).body).toMatchObject({ total: 1070, insurerShare: 856, left: 214 });
    expect((await pay(id, 215)).status).toBeGreaterThanOrEqual(400);
    const paid = await pay(id, 100);
    expect(paid.status).toBe(201);
    const same = await Promise.all([pay(id, 114), pay(id, 114)]);
    expect(same.map(({ status }) => status === 201).filter(Boolean)).toHaveLength(1);
    expect((await act(owner, id, 'void', { reason: 'x' })).body.code).toBe('refund_first');
    const back = await desk.post(`/payments/${paid.body.id}/refund`, { note: 'x', requestKey: randomUUID() });
    expect(back.status).toBe(201);
    expect((await desk.get(`/bills/${id}`)).body).toMatchObject({ paid: 114, left: 100 });

    expect((await act(owner, id, 'claim', { claim: 'PAID' })).body.code).toBe('wrong_step');
    await act(owner, id, 'claim', { claim: 'SENT' });
    expect((await act(owner, id, 'claim', { claim: 'REFUSED' })).status).toBe(422);
    expect((await act(owner, id, 'claim', { claim: 'REFUSED', note: 'غير مغطى' })).status).toBe(204);
    expect((await desk.get(`/bills/${id}`)).body).toMatchObject({ insurerShare: 0, left: 956 });
  });

  it('P15-10 each role reaches only its own part', async () => {
    const paths = [
      '/beds',
      '/ward/work',
      '/ward/alerts',
      '/ward/diseases',
      '/surgeries',
      '/surgeries/plan',
      '/emergency',
      '/tests',
      '/tests/unread',
      '/bills',
      '/setup/fields',
    ];
    const reach = async (client: Client) => {
      const open: string[] = [];
      for (const path of paths) if ((await client.get(path)).status === 200) open.push(path);
      return open;
    };
    expect(await reach(desk)).toEqual(['/beds', '/surgeries', '/emergency', '/bills']);
    expect(await reach(nurse)).toEqual([
      '/beds',
      '/ward/work',
      '/ward/alerts',
      '/ward/diseases',
      '/surgeries',
      '/emergency',
      '/tests',
    ]);
    expect(await reach(doctor)).toEqual(paths.slice(0, 9));
    expect(await reach(await clinic.as('MANAGER'))).toEqual([
      '/beds',
      '/surgeries',
      '/surgeries/plan',
      '/emergency',
      '/bills',
      '/setup/fields',
    ]);
    expect(await reach(await clinic.asParent())).toEqual([]);
  });
});
