import { type Client, TestClinic } from './client.js';
import { refill } from './database.setup.js';
import { Make } from './make.js';

const day = 86_400_000;

describe('phase 13: beds', () => {
  let clinic: TestClinic;
  let make: Make;
  let [desk, nurse, doctor]: Client[] = [];
  let ward: number;
  const signs = { respiration: 16, oxygen: 98, systolic: 120, pulse: 75, temperatureC: 37 };

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor] = [await clinic.as('RECEPTION'), await clinic.as('NURSE'), await clinic.as('DOCTOR')];
    make = new Make(clinic, desk);
    await make.open();
    await (await clinic.as('OWNER')).patch('/clinic/settings', { patients: 'EVERYONE' });
    ward = await make.line('departments', { nameAr: 'باطنة', nameEn: 'Ward B', kind: 'WARD' });
  });
  afterAll(async () => {
    await clinic.close();
    await refill(process.env.DATABASE_URL!);
  });

  let rooms = 0;
  const room = async (count: number, over: object = {}): Promise<number[]> => {
    const id = await make.line('rooms', { departmentId: ward, name: `R${++rooms}`, nightPrice: 500, ...over });
    await (await clinic.as('OWNER')).post(`/rooms/${id}/beds`, { count });
    return (await clinic.database.bed.findMany({ where: { roomId: id }, orderBy: { id: 'asc' } })).map((bed) => bed.id);
  };
  const ask = async (sex: 'MALE' | 'FEMALE' = 'MALE', over: object = {}) => {
    const { id: patientId } = await make.adult(sex);
    const [expectedFrom, expectedTo] = [new Date().toISOString(), new Date(Date.now() + 2 * day).toISOString()];
    const answer = await desk.post('/admissions', {
      patientId,
      departmentId: ward,
      doctorId: 3,
      reason: 'ضيق تنفس',
      expectedFrom,
      expectedTo,
      ...over,
    });
    expect(answer.status).toBe(201);
    return { id: answer.body.id as number, patientId };
  };
  const version = async (id: number) => (await clinic.database.admission.findUniqueOrThrow({ where: { id } })).version;
  const act = async (client: Client, id: number, what: string, body: object = {}) =>
    client.post(`/admissions/${id}/${what}`, { ...body, version: await version(id) });
  const inBed = async (bedId: number, sex: 'MALE' | 'FEMALE' = 'MALE') => {
    const stay = await ask(sex);
    expect((await act(desk, stay.id, 'admit', { bedId })).status).toBe(204);
    return stay;
  };

  it('P13-01 a stay runs from the request to the discharge, and the bed waits for cleaning', async () => {
    const [one, two] = await room(2);
    const { id, patientId } = await ask();
    expect((await act(desk, id, 'admit')).body.fields).toEqual({ bedId: 'needed' });
    expect((await act(desk, id, 'reserve', { bedId: one })).status).toBe(204);
    expect((await act(desk, id, 'admit')).status).toBe(204);
    expect((await act(nurse, id, 'move', { bedId: two })).status).toBe(204);
    const again = {
      patientId,
      departmentId: ward,
      doctorId: 3,
      reason: 'x',
      expectedFrom: new Date().toISOString(),
      expectedTo: new Date(Date.now() + day).toISOString(),
    };
    expect((await desk.post('/admissions', again)).body.code).toBe('has_open_stay');
    expect((await act(nurse, id, 'discharge', { outcome: 'HOME', summary: 'x' })).status).toBe(403);
    expect((await act(doctor, id, 'discharge', { outcome: 'HOME', summary: 'تحسن' })).status).toBe(204);
    const beds = await clinic.database.bed.findMany({ where: { id: { in: [one, two] } } });
    expect(beds.map(({ state }) => state)).toEqual(['CLEANING', 'CLEANING']);
    const next = await ask();
    expect((await act(desk, next.id, 'admit', { bedId: two })).body.code).toBe('bed_not_ready');
    expect((await nurse.put(`/beds/${two}/state`, { state: 'READY' })).status).toBe(204);
    expect((await act(desk, next.id, 'admit', { bedId: two })).status).toBe(204);
    expect((await nurse.put(`/beds/${two}/state`, { state: 'REPAIR' })).body.code).toBe('bed_taken');
    const place = (await nurse.get(`/beds?departmentId=${ward}`)).body[0];
    expect(place).toMatchObject({ beds: 2, taken: 1, free: 0 });
  });

  it('P13-12 a stopped bed takes nobody, and a reserved one is not counted as free', async () => {
    const [one, two, three] = await room(3);
    const set = (bedId: number, state: string) => nurse.put(`/beds/${bedId}/state`, { state });
    const { id } = await ask();
    for (const state of ['REPAIR', 'BROKEN', 'REMOVED']) {
      expect((await set(one, state)).status).toBe(204);
      expect((await act(desk, id, 'reserve', { bedId: one })).body.code).toBe('bed_not_ready');
    }
    expect((await act(desk, id, 'reserve', { bedId: two })).status).toBe(204);
    expect((await set(two, 'BROKEN')).body.code).toBe('bed_taken');
    const { roomId } = await clinic.database.bed.findUniqueOrThrow({ where: { id: three } });
    const [place, ...others] = (await nurse.get(`/beds?roomId=${roomId}`)).body;
    expect(others).toEqual([]);
    // The removed bed is shown, and not counted.
    expect(place).toMatchObject({ beds: 2, taken: 0, free: 1 });
    expect(place.rooms).toHaveLength(1);
    expect(place.rooms[0].beds.map(({ state }: { state: string }) => state)).toEqual(['REMOVED', 'READY', 'READY']);
    expect(place.rooms[0].beds[1].next[0].admission.id).toBe(id);
  });

  it('P13-02 two who press together never get the same bed', async () => {
    const [bedId] = await room(1);
    const stays = [];
    for (let count = 0; count < 5; count++) stays.push(await ask());
    const answers = await Promise.all(stays.map(({ id }) => act(desk, id, 'admit', { bedId })));
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409, 409, 409, 409]);
    expect(await clinic.database.bedStay.count({ where: { bedId, status: 'OCCUPIED' } })).toBe(1);
  });

  it('P13-02 a man and a woman who enter an empty shared room together do not both get in', async () => {
    const [one, two] = await room(2);
    const [him, her] = [await ask('MALE'), await ask('FEMALE')];
    const answers = await Promise.all([
      act(desk, him.id, 'admit', { bedId: one }),
      act(desk, her.id, 'admit', { bedId: two }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
  });

  it('P13-03 a promised bed is kept, and the wrong room is refused', async () => {
    const [bedId] = await room(1, { guests: 'FEMALE' });
    const [him, her, late] = [await ask('MALE'), await ask('FEMALE'), await ask('FEMALE')];
    expect((await act(desk, him.id, 'reserve', { bedId })).body.code).toBe('wrong_guests');
    expect((await act(desk, her.id, 'reserve', { bedId })).status).toBe(204);
    expect((await act(desk, late.id, 'admit', { bedId })).body.code).toBe('bed_taken');
    const critical = await ask('FEMALE', { roomKind: 'INTENSIVE' });
    expect((await act(desk, critical.id, 'reserve', { bedId })).body.code).toBe('less_care');
    expect((await act(desk, her.id, 'cancel', { reason: 'لن يحضر' })).status).toBe(204);
    expect((await act(desk, late.id, 'admit', { bedId })).status).toBe(204);
  });

  it('P13-04 a plan is saved whole or not at all, and the suggestions can all be saved', async () => {
    const beds = await room(3, { kind: 'PRIVATE' });
    const stays = [await ask('MALE'), await ask('FEMALE')];
    const choice = async (index: number, bedId: number) => ({
      admissionId: stays[index].id,
      bedId,
      version: await version(stays[index].id),
    });
    const clash = await desk.post('/beds/plan', { choices: [await choice(0, beds[0]), await choice(1, beds[0])] });
    expect(clash.body.code).toBe('bed_taken');
    expect(await clinic.database.bedStay.count({ where: { bedId: beds[0] } })).toBe(0);

    const found = (await desk.get('/beds/suggestions')).body as {
      admission: { id: number; version: number };
      bed: { id: number } | null;
    }[];
    const choices = found.flatMap(({ admission, bed }) =>
      bed ? [{ admissionId: admission.id, version: admission.version, bedId: bed.id }] : [],
    );
    expect(choices.length).toBeGreaterThan(1);
    expect((await desk.post('/beds/plan', { choices })).status).toBe(204);
  });

  it('P13-07 the outlook names each ward and fourteen days', async () => {
    const [found] = (await nurse.get('/beds/outlook')).body.filter(({ id }: { id: number }) => id === ward);
    expect(found.days).toHaveLength(14);
    for (const { low, high, fullChance } of found.days)
      expect(low <= high && fullChance >= 0 && fullChance <= 1).toBe(true);
  });

  it('P13-08 signs give a score, and a patient who gets worse comes first in the work of the ward', async () => {
    const [one, two] = await room(2);
    const [well, ill] = [await inBed(one), await inBed(two)];
    expect((await nurse.post(`/admissions/${well.id}/signs`, signs)).body).toMatchObject({ score: 0, danger: 'low' });
    await nurse.post(`/admissions/${ill.id}/signs`, signs);
    const worse = await nurse.post(`/admissions/${ill.id}/signs`, {
      ...signs,
      respiration: 26,
      oxygen: 90,
      pulse: 118,
    });
    expect(worse.body).toMatchObject({ score: 8, danger: 'emergency' });
    const { watch } = (await nurse.get(`/ward/work?departmentId=${ward}`)).body;
    expect(watch[0]).toMatchObject({ admissionId: ill.id, score: 8 });
    expect(watch.some(({ admissionId }: { admissionId: number }) => admissionId === well.id)).toBe(false);
  });

  it('P13-09 P13-10 a ward medicine is checked, and each dose is given once', async () => {
    const [bedId] = await room(1);
    const { id, patientId } = await inBed(bedId);
    const medicine = await clinic.database.medicine.findFirstOrThrow({
      where: { isActive: true },
      include: { ingredients: true },
      orderBy: { id: 'asc' },
    });
    const order = { medicineId: medicine.id, amountPerDose: 5, everyHours: 6, days: 2 };
    const orders = `/admissions/${id}/medicines`;
    expect((await nurse.post(orders, order)).status).toBe(403);
    expect((await doctor.post(orders, order)).body.code).toBe('allergies_not_reviewed');
    await clinic.database.patient.update({ where: { id: patientId }, data: { allergiesReviewedAt: new Date() } });
    const allergy = await clinic.database.allergy.create({
      data: {
        patientId,
        substance: 'x',
        severity: 'SEVERE',
        ingredientId: medicine.ingredients[0].ingredientId,
        recordedById: 3,
      },
    });
    expect((await doctor.post(orders, order)).body.code).toBe('allergy_stop');
    await clinic.database.allergy.update({
      where: { id: allergy.id },
      data: { endedAt: new Date(), endedReason: 'x' },
    });
    const made = await doctor.post(orders, { ...order, overrideReason: 'جرعة بالغ' });
    expect(made.status).toBe(201);

    const { care } = (await nurse.get(`/admissions/${id}`)).body;
    const [dueAt] = care.medicines[0].due;
    const give = (body: object) => nurse.post(`/ward-medicines/${made.body.id}/doses`, body);
    const twice = await Promise.all([give({ dueAt }), give({ dueAt })]);
    expect(twice.map(({ status }) => status).sort()).toEqual([201, 409]);
    const next = new Date(Date.parse(dueAt) + 6 * 3_600_000).toISOString();
    expect((await give({ dueAt: next })).body.code).toBe('dose_too_early');
    expect((await give({ dueAt: new Date(Date.parse(dueAt) + 60_000).toISOString() })).body.code).toBe('not_due');
    expect((await give({ dueAt: next, state: 'REFUSED' })).body.fields).toEqual({ note: 'needed' });
  });

  it('P13-14 the beds offered to a patient are exactly those that a move accepts', async () => {
    const [from, dirty] = await room(2);
    const [women] = await room(1, { guests: 'FEMALE' });
    const [kept, open] = await room(2);
    const him = await inBed(from);
    expect((await nurse.put(`/beds/${dirty}/state`, { state: 'CLEANING' })).status).toBe(204);
    expect((await act(desk, (await ask()).id, 'reserve', { bedId: kept })).status).toBe(204);

    const offered = async () => (await nurse.get(`/admissions/${him.id}/beds`)).body;
    const { beds, version: seen } = await offered();
    const ids = beds.map(({ id }: { id: number }) => id);
    expect(ids).toContain(open);
    for (const bedId of [from, dirty, women, kept]) expect(ids).not.toContain(bedId);
    for (const [bedId, code] of [
      [dirty, 'bed_not_ready'],
      [women, 'wrong_guests'],
      [kept, 'bed_taken'],
    ])
      expect((await act(nurse, him.id, 'move', { bedId })).body.code).toBe(code);

    expect((await nurse.post(`/admissions/${him.id}/move`, { bedId: open, version: seen })).status).toBe(204);
    // A second screen that still shows the old bed is refused.
    const late = await nurse.post(`/admissions/${him.id}/move`, { bedId: from, version: seen });
    expect(late.body.code).toBe('changed_by_someone_else');
    // Now a woman no longer fits beside him.
    const her = await ask('FEMALE');
    const forHer = (await nurse.get(`/admissions/${her.id}/beds`)).body.beds.map(({ id }: { id: number }) => id);
    expect(forHer).toContain(women);
    expect(forHer).not.toContain(kept);
  });

  it('P13-13 a bed is marked for risk, late signs and a late medicine, and the mark goes when the work is done', async () => {
    const [well, ill, slow] = await room(3);
    const stays = [await inBed(well), await inBed(ill), await inBed(slow)];
    const { roomId } = await clinic.database.bed.findUniqueOrThrow({ where: { id: well } });
    const alerts = async () => (await nurse.get(`/ward/alerts?roomId=${roomId}`)).body;
    expect(await alerts()).toEqual([]);

    await nurse.post(`/admissions/${stays[1].id}/signs`, { ...signs, respiration: 26, oxygen: 90, pulse: 118 });
    const medicine = await clinic.database.medicine.findFirstOrThrow({ where: { isActive: true } });
    const ordered = (hoursAgo: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 - hoursAgo * 3_600_000);
    const order = await clinic.database.wardMedicine.create({
      data: {
        admissionId: stays[2].id,
        medicineId: medicine.id,
        amountPerDose: 5,
        everyHours: 6,
        startsAt: ordered(1),
        endsAt: ordered(-48),
        orderedById: 3,
      },
    });
    await clinic.database.admission.update({ where: { id: stays[2].id }, data: { admittedAt: ordered(3) } });
    expect(await alerts()).toEqual([
      { bedId: ill, danger: 'emergency', signsLate: false, doseLate: false },
      { bedId: slow, danger: null, signsLate: true, doseLate: true },
    ]);

    await nurse.post(`/admissions/${stays[1].id}/signs`, signs);
    await nurse.post(`/admissions/${stays[2].id}/signs`, signs);
    expect((await nurse.post(`/ward-medicines/${order.id}/doses`, { dueAt: ordered(1).toISOString() })).status).toBe(
      201,
    );
    expect(await alerts()).toEqual([]);
    expect((await desk.get('/ward/alerts')).status).toBe(403);
  });

  it('P13-11 reception sees the place and the dates, and nothing medical', async () => {
    const [bedId] = await room(1);
    const { id } = await inBed(bedId);
    await doctor.post(`/admissions/${id}/notes`, { note: 'سر طبي' });
    const seen = await desk.get(`/admissions/${id}`);
    expect(seen.body.stays[0].bed.id).toBe(bedId);
    expect(seen.raw).not.toMatch(/سر طبي|ضيق تنفس|care/);
    expect((await nurse.get(`/admissions/${id}`)).body.care.notes[0].note).toBe('سر طبي');
    for (const path of ['/ward/work', `/forms/ADMISSION/${id}`])
      expect((await clinic.visitor().get(path)).status).toBe(401);
    expect((await desk.get('/ward/work')).status).toBe(403);
  });
});
