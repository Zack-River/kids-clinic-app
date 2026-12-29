import { type Client, TestClinic } from './client.js';
import { refill } from './database.setup.js';
import { Make } from './make.js';
import { RemindersService } from '../src/messages/reminders.service.js';

describe('phase 12: one app for any clinic', () => {
  let clinic: TestClinic;
  let make: Make;
  let [owner, manager, desk, nurse, doctor]: Client[] = [];

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [owner, manager, desk] = [await clinic.as('OWNER'), await clinic.as('MANAGER'), await clinic.as('RECEPTION')];
    [nurse, doctor] = [await clinic.as('NURSE'), await clinic.as('DOCTOR')];
    make = new Make(clinic, desk);
  });
  afterAll(async () => {
    await clinic.close();
    await refill(process.env.DATABASE_URL!);
  });

  it('P12-07 a children’s clinic keeps its age limit until the owner opens it to everyone', async () => {
    await expect(make.adult()).rejects.toThrow('birthDate');
    expect((await owner.patch('/clinic/settings', { patients: 'EVERYONE' })).status).toBe(200);
    const { id } = await make.adult('FEMALE');
    const { guardians, fullName } = (await desk.get(`/patients/${id}`)).body;
    expect(guardians).toMatchObject([{ relationship: 'SELF', fullName }]);
  });

  it('P12-01 a ready-made start adds what is missing, and nothing twice', async () => {
    const keys = (await owner.get('/setup/profiles')).body.map(({ key }: { key: string }) => key);
    expect(keys).toEqual(
      expect.arrayContaining(['children', 'dental', 'eyes', 'women', 'heart', 'centre', 'hospital']),
    );
    expect((await manager.post('/setup/profile', { profile: 'hospital' })).status).toBe(403);
    const first = await owner.post('/setup/profile', { profile: 'hospital' });
    expect(first.status).toBe(200);
    expect(first.body.departments).toBeGreaterThan(8);
    expect((await owner.post('/setup/profile', { profile: 'hospital' })).body).toEqual({
      departments: 0,
      services: 0,
      fields: 0,
    });
    const about = (await clinic.visitor().get('/clinic')).body;
    expect(about).toMatchObject({ size: 'HOSPITAL', patients: 'EVERYONE' });
    expect(about.modules).toEqual(expect.arrayContaining(['beds', 'surgery', 'emergency', 'tests', 'bills']));
    // Every ready-made start works, one after the other.
    for (const profile of keys) expect((await owner.post('/setup/profile', { profile })).status).toBe(200);
  });

  it('P12-02 a part that is off refuses everyone, and one with open work stays on', async () => {
    await make.open(['vaccines', 'growth', 'games']);
    for (const one of [owner, desk, nurse, doctor]) expect((await one.get('/beds')).status).toBe(403);
    await make.open();
    expect((await nurse.get('/beds')).status).toBe(200);
    const departmentId = await make.line('departments', { nameAr: 'قسم', nameEn: 'Ward A', kind: 'WARD' });
    const { id: patientId } = await make.adult();
    const [expectedFrom, expectedTo] = [new Date().toISOString(), new Date(Date.now() + 2 * 86_400_000).toISOString()];
    const stay = await desk.post('/admissions', {
      patientId,
      departmentId,
      doctorId: 3,
      reason: 'متابعة',
      expectedFrom,
      expectedTo,
    });
    expect(stay.status).toBe(201);
    const off = await owner.patch('/clinic/settings', { modules: ['surgery'] });
    expect([off.status, off.body.code]).toEqual([409, 'part_in_use']);
    expect((await manager.patch('/clinic/settings', { modules: [] })).status).toBe(403);
    await desk.post(`/admissions/${stay.body.id}/cancel`, { reason: 'x', version: 0 });
    expect((await owner.patch('/clinic/settings', { modules: ['vaccines', 'growth', 'games'] })).status).toBe(200);
  });

  it('P12-03 P12-04 its own questions are checked, belong to a department, and hide what is medical', async () => {
    const skin = await make.line('departments', { nameAr: 'جلدية', nameEn: 'Skin X' });
    const teeth = await make.line('departments', { nameAr: 'أسنان', nameEn: 'Teeth X' });
    const add = async (nameEn: string, over: object) =>
      (await owner.post('/setup/fields', { place: 'VISIT', nameAr: nameEn, nameEn, ...over })).body.id;
    const size = await add('Spot size', { kind: 'NUMBER', departmentId: skin, unit: 'mm', maximum: 50 });
    const tooth = await add('Tooth', { kind: 'NUMBER', departmentId: teeth, minimum: 11, maximum: 48 });
    const options = [
      { nameAr: 'أ', nameEn: 'A' },
      { nameAr: 'ب', nameEn: 'B' },
    ];
    const kind = await add('Type of skin', { kind: 'CHOICE', departmentId: skin, options });
    const plain = await add('Came by', { kind: 'TEXT', departmentId: skin, isMedical: false, isRequired: true });
    expect(
      (
        await owner.post('/setup/fields', {
          place: 'VISIT',
          kind: 'CHOICE',
          nameAr: 'x',
          nameEn: 'One',
          options: options.slice(1),
        })
      ).body.fields,
    ).toHaveProperty('options');
    // Only a largest value is set, so a new smallest value below it is fine.
    expect((await owner.patch(`/setup/fields/${size}`, { minimum: 5 })).status).toBe(204);
    expect((await owner.patch(`/setup/fields/${size}`, { minimum: 60 })).status).toBe(422);

    const { visitId } = await make.waiting();
    await clinic.database.visit.update({ where: { id: visitId }, data: { departmentId: skin } });
    const path = `/forms/VISIT/${visitId}`;
    const asked = (await nurse.get(path)).body.map(({ id }: { id: number }) => id);
    expect(asked).toEqual(expect.arrayContaining([size, kind, plain]));
    expect(asked).not.toContain(tooth);
    const chosen = (await nurse.get(path)).body.find(({ id }: { id: number }) => id === kind).options[1].id;
    const wrong = await nurse.put(path, { answers: { [size]: 80, [kind]: 999_999, [plain]: '' } });
    expect(wrong.body.fields).toEqual({
      [`answers.${size}`]: 'too_big',
      [`answers.${kind}`]: 'invalid_value',
      [`answers.${plain}`]: 'needed',
    });
    expect((await nurse.put(path, { answers: { [tooth]: 12 } })).body.code).toBe('not_asked');
    expect((await nurse.put(path, { answers: { [size]: 12.5, [kind]: chosen, [plain]: 'مواصلات' } })).status).toBe(204);
    const saved = new Map(
      (await nurse.get(path)).body.map(({ id, value }: { id: number; value: unknown }) => [id, value]),
    );
    expect([saved.get(size), saved.get(kind), saved.get(plain)]).toEqual([12.5, chosen, 'مواصلات']);

    const seen = (await desk.get(path)).body.map(({ id }: { id: number }) => id);
    expect(seen).toContain(plain);
    expect(seen).not.toContain(size);
    expect((await desk.put(path, { answers: { [size]: 10 } })).body.code).toBe('not_asked');
  });

  it('P12-05 a position gives exactly its permissions, at once', async () => {
    const made = (permissions: string[]) =>
      owner.post('/setup/positions', { nameAr: 'خزينة', nameEn: 'Cashier', permissions });
    for (const never of ['medical', 'staff.manage', 'settings.manage', 'test.order', 'nothing'])
      expect((await made([never])).status).toBe(422);
    expect(
      (await manager.post('/setup/positions', { nameAr: 'x', nameEn: 'x', permissions: ['family.read'] })).status,
    ).toBe(403);
    const { id: positionId } = (await made(['family.read', 'money.take'])).body;
    const nurseId = (await clinic.database.user.findFirstOrThrow({ where: { role: 'NURSE' }, orderBy: { id: 'asc' } }))
      .id;
    expect((await nurse.get('/doctors/3/hours')).status).toBe(200);
    expect((await owner.patch(`/staff/${nurseId}`, { positionId })).status).toBeLessThan(300);
    const again = await clinic.as('NURSE');
    expect((await again.get('/doctors/3/hours')).status).toBe(403);
    expect((await again.get('/patients?search=ا')).status).toBe(200);
    // A change of the position counts for the next request, without signing in again.
    await owner.put(`/setup/positions/${positionId}`, {
      nameAr: 'خزينة',
      nameEn: 'Cashier',
      permissions: ['visit.read'],
    });
    expect([(await again.get('/doctors/3/hours')).status, (await again.get('/patients?search=ا')).status]).toEqual([
      200, 403,
    ]);
    expect(
      (
        await owner.put(`/setup/positions/${positionId}`, {
          nameAr: 'x',
          nameEn: 'x',
          permissions: ['visit.read'],
          isActive: false,
        })
      ).body.code,
    ).toBe('position_in_use');
    await owner.patch(`/staff/${nurseId}`, { positionId: null });
  });

  it('P12-06 a service sets the length and the price of a visit', async () => {
    const departmentId = await make.line('departments', { nameAr: 'أسنان ٢', nameEn: 'Teeth Y' });
    const serviceId = await make.line('services', {
      nameAr: 'حشو',
      nameEn: 'Filling Y',
      departmentId,
      minutes: 45,
      price: 640,
    });
    const { id: patientId } = await make.patient();
    const day = make.day(1, 2);
    const times: string[] = (await desk.get(`/doctors/3/free-times?day=${day}&serviceId=${serviceId}`)).body;
    expect(times.length).toBeGreaterThan(0);
    expect(times.length).toBeLessThan((await make.freeTimes(day)).length);
    const visit = await desk.post('/visits', { patientId, doctorId: 3, startsAt: times[0], serviceId });
    expect(visit.status).toBe(201);
    const row = await clinic.database.visit.findUniqueOrThrow({ where: { id: visit.body.id } });
    expect([Number(row.fee), (row.endsAt.getTime() - row.startsAt.getTime()) / 60_000, row.departmentId]).toEqual([
      640,
      45,
      departmentId,
    ]);
  });

  it('P12-08 a part that is off is gone for parents, reminders and warnings too', async () => {
    const parent = await clinic.asParent();
    const [{ id }] = (await parent.get('/portal/me')).body.patients;
    const vaccines = async () => (await parent.get(`/portal/patients/${id}`)).body.vaccines;
    await make.open(['vaccines', 'growth']);
    expect(await vaccines()).toMatchObject({ given: expect.any(Array), due: expect.any(Array) });
    await make.open([]);
    expect(await vaccines()).toBeNull();
    expect((await doctor.get('/warnings/growth')).body).toEqual([]);
    const template = 'vaccine_due';
    await clinic.database.message.deleteMany({ where: { template } });
    await clinic.app.get(RemindersService).prepare();
    expect(await clinic.database.message.count({ where: { template } })).toBe(0);
    await make.open();
  });

  it('P12-09 a place for everyone does not speak about a child', async () => {
    const wording = async () => (await owner.get('/consent-wording')).body;
    await owner.patch('/clinic/settings', { patients: 'CHILDREN' });
    const child = await wording();
    await owner.patch('/clinic/settings', { patients: 'EVERYONE' });
    const all = await wording();
    expect([/my child/.test(child.CARE_RECORD.en), /child/.test(all.CARE_RECORD.en)]).toEqual([true, false]);
    expect(all.version).not.toBe(child.version);
    const { id: patientId, guardianId } = await make.patient();
    await desk.post(`/patients/${patientId}/consents`, { guardianId, purpose: 'CARE_RECORD' });
    expect((await desk.get(`/patients/${patientId}/consents`)).body[0].wordingVersion).toBe(all.version);
  });
});
