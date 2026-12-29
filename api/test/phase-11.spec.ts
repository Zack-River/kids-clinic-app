import { localDay, momentAt } from '../src/common/clock.js';
import { DayService } from '../src/day/day.service.js';
import { type Answer, type Client, TestClinic } from './client.js';
import { Make } from './make.js';

describe('phase 11: the entrance', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let owner: Client;
  let doctor: Client;
  let door: string;
  let today: string;
  let usualHours: Awaited<ReturnType<typeof clinic.database.doctorHour.findMany>>;
  const at = (minute: number) => momentAt(today, minute, clinic.config.timezone);
  const cookieOf = ({ headers }: Answer) => /clinic_gate=[^;]+/.exec([headers['set-cookie']].flat().join(';'))![0];
  const gate = (method: 'GET' | 'POST', path: string, body?: unknown, cookie = door): Promise<Answer> =>
    clinic.visitor('10.11.0.1').send(method, path, body, { cookie });
  const newGate = async (name: string) => cookieOf(await (await clinic.as('MANAGER')).post('/gates', { name }));

  let family = 0;
  const born = '2023-05-17';
  const patient = async () => {
    const phone = `0100${String(7_000_000 + ++family)}`;
    const made = await make.patient({
      birthDate: born,
      guardian: { relationship: 'MOTHER', person: { fullName: 'أم عند الباب', phone } },
    });
    return { ...made, phone };
  };
  const find = async (phone: string) => (await gate('POST', '/gate/find', { phone, birthDate: born })).body;
  const book = async (patientId: number, minute: number) =>
    (await desk.post('/visits', { patientId, doctorId: make.doctorId, startsAt: at(minute).toISOString() })).body.id;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    today = localDay(new Date(), clinic.config.timezone);
    vi.useFakeTimers({ toFake: ['Date'], now: at(600) });
    [desk, owner, doctor] = [await clinic.as('RECEPTION'), await clinic.as('OWNER'), await clinic.as('DOCTOR')];
    make = new Make(clinic, desk);
    usualHours = await clinic.database.doctorHour.findMany();
    await clinic.database.doctorHour.deleteMany();
    await clinic.database.doctorHour.createMany({
      data: Array.from({ length: 7 }, (_, weekday) => ({
        doctorId: make.doctorId,
        weekday,
        startMinute: 540,
        endMinute: 960,
        slotMinutes: 15,
      })),
    });
    door = await newGate('Main door');
  });
  afterAll(async () => {
    vi.useRealTimers();
    // The other files share this clinic.
    await clinic.database.doctorHour.deleteMany();
    await clinic.database.doctorHour.createMany({ data: usualHours });
    await clinic.close();
  });
  beforeEach(async () => {
    vi.setSystemTime(at(600));
    await clinic.database.visit.updateMany({
      where: { status: { in: ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'] } },
      data: { status: 'NO_SHOW' },
    });
    const keys = await clinic.redis.keys('gate-wrong*');
    if (keys.length) await clinic.redis.del(...keys);
    clinic.app.get(DayService).changed();
  });

  it('P11-01 only a manager opens an entrance screen, and it holds no staff session', async () => {
    expect((await clinic.visitor().get('/gate')).body.code).toBe('gate_closed');
    expect((await owner.get('/gate')).body.code).toBe('gate_closed');
    for (const who of [desk, doctor]) expect((await who.post('/gates', { name: 'x' })).status).toBe(403);

    const manager = await clinic.as('MANAGER');
    const old = manager.cookie;
    const opened = await manager.post('/gates', { name: 'Side door' });
    expect(opened.status).toBe(201);
    expect(String(opened.headers['set-cookie'])).toMatch(/clinic_gate=[^;]+;.*HttpOnly.*SameSite=Strict/i);
    manager.cookie = old;
    expect((await manager.get('/auth/me')).status).toBe(401);

    const side = cookieOf(opened);
    expect((await gate('GET', '/gate', undefined, side)).body.name).toBe('Side door');
    for (const path of ['/visits', '/patients', '/gate-calls', '/portal/me'])
      expect((await gate('GET', path, undefined, side)).status).toBe(401);
    const stored = await clinic.database.gate.findUniqueOrThrow({ where: { id: opened.body.id } });
    expect(side).not.toContain(stored.keyHash);
  });

  it('P11-01 a closed screen stops at once, and both steps are in the log', async () => {
    const side = await newGate('Back door');
    const { id } = (await owner.get('/gates')).body.find(({ name }: { name: string }) => name === 'Back door');
    expect((await owner.send('DELETE', `/gates/${id}`)).status).toBe(204);
    expect((await owner.send('DELETE', `/gates/${id}`)).status).toBe(404);
    expect((await gate('GET', '/gate', undefined, side)).body.code).toBe('gate_closed');
    const log = await clinic.database.auditLog.findMany({ where: { subjectType: 'Gate', subjectId: id } });
    expect(log.map(({ action }) => action).toSorted()).toEqual(['gate_closed', 'gate_opened']);
  });

  it('P11-02 needs the phone and the date of birth together, and shows the first name only', async () => {
    const { phone } = await patient();
    const found = await find(phone);
    expect(found.patients).toEqual([{ pass: expect.any(String), name: 'طفل', visit: null }]);
    const wrongDate = await gate('POST', '/gate/find', { phone, birthDate: '2023-05-18' });
    const wrongPhone = await gate('POST', '/gate/find', { phone: '01099999999', birthDate: born });
    expect(wrongDate).toMatchObject({ status: 404, body: { code: 'gate_unknown' } });
    expect(wrongPhone.body).toEqual(wrongDate.body);
    expect((await gate('POST', '/gate/find', { phone: '12', birthDate: born })).body.fields).toEqual({
      phone: 'not_a_phone',
    });
  });

  it('P11-02 stops guessing the date for one phone, and guessing at one screen', async () => {
    const { phone } = await patient();
    const guess = (day: number, to = phone) =>
      gate('POST', '/gate/find', { phone: to, birthDate: `2022-01-${String(day).padStart(2, '0')}` });
    for (let day = 1; day <= 5; day++) expect((await guess(day)).status).toBe(404);
    expect((await guess(6)).status).toBe(429);
    expect((await gate('POST', '/gate/find', { phone, birthDate: born })).status).toBe(429);
    const other = await patient();
    expect((await find(other.phone)).patients).toHaveLength(1);
    for (let one = 0; one < 25; one++) await guess(1, `0100600${String(1000 + one)}`);
    expect((await gate('POST', '/gate/find', { phone: other.phone, birthDate: born })).status).toBe(429);
  });

  it('P11-03 checks a booked patient in once, also when it is pressed many times at once', async () => {
    const { id, phone } = await patient();
    const visitId = await book(id, 615);
    const { patients, doctors } = await find(phone);
    expect(doctors).toEqual([]);
    expect(patients[0].visit).toMatchObject({ isHere: false, startsAt: at(615).toISOString() });
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => gate('POST', '/gate/arrive', { pass: patients[0].pass })),
    );
    expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(201));
    expect(new Set(answers.map(({ body }) => body.number)).size).toBe(1);
    expect((await desk.get(`/visits/${visitId}`)).body).toMatchObject({
      status: 'CHECKED_IN',
      queueNumber: answers[0].body.number,
    });
    const log = await clinic.database.auditLog.findMany({ where: { subjectType: 'Visit', subjectId: visitId } });
    expect(log.filter(({ action }) => action === 'gate_arrival')).toHaveLength(1);
    expect((await find(phone)).patients[0].visit.isHere).toBe(true);
  });

  it('P11-03 does not let a family pass the others by coming hours early', async () => {
    const { id, phone } = await patient();
    await book(id, 675);
    const { pass, visit } = (await find(phone)).patients[0];
    expect(visit.opensAt).toBe(at(615).toISOString());
    expect((await gate('POST', '/gate/arrive', { pass })).body.code).toBe('gate_too_early');
    const walkIn = await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId });
    expect(walkIn.body.code).toBe('patient_has_visit');
    vi.setSystemTime(at(616));
    const again = (await find(phone)).patients[0].pass;
    expect((await gate('POST', '/gate/arrive', { pass: again })).status).toBe(201);
  });

  it('P11-04 gives a turn with a doctor who has room, and records the family who took it', async () => {
    const { id, phone, guardianId } = await patient();
    const { patients, doctors } = await find(phone);
    expect(doctors).toEqual([{ id: make.doctorId, name: expect.any(String), wait: expect.any(Number), isFull: false }]);
    const { pass } = patients[0];
    expect((await gate('POST', '/gate/arrive', { pass })).body.code).toBe('no_visit_today');
    expect((await gate('POST', '/gate/arrive', { pass, doctorId: 1 })).body.code).toBe('gate_turns_closed');
    const taken = await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId });
    expect(taken).toMatchObject({ status: 201, body: { status: 'CHECKED_IN', before: 0 } });
    const visit = await clinic.database.visit.findFirstOrThrow({ where: { patientId: id }, orderBy: { id: 'desc' } });
    expect(visit).toMatchObject({ isWalkIn: true, requestedById: guardianId, createdById: null });
    expect((await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId })).body.code).toBe('already_waiting');
  });

  it('P11-04 takes no turns when the day is full, when nobody works or when the owner says so', async () => {
    const { phone } = await patient();
    vi.setSystemTime(at(930));
    for (let one = 0; one < 5; one++) await make.waiting();
    const full = await find(phone);
    expect(full.doctors[0].isFull).toBe(true);
    const { pass } = full.patients[0];
    expect((await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId })).body.code).toBe('doctor_full');

    vi.setSystemTime(at(1000));
    clinic.app.get(DayService).changed();
    expect((await find(phone)).doctors).toEqual([]);

    vi.setSystemTime(at(600));
    clinic.app.get(DayService).changed();
    await owner.patch('/clinic/settings', { gate_turns: false });
    const off = await find(phone);
    expect(off.doctors).toEqual([]);
    const refused = await gate('POST', '/gate/arrive', { pass: off.patients[0].pass, doctorId: make.doctorId });
    expect(refused.body.code).toBe('gate_turns_closed');
    await owner.patch('/clinic/settings', { gate_turns: true });
  });

  it('P11-05 the code on the screen serves a parent for a few minutes, and only their own patients', async () => {
    const parent = await clinic.asParent('10.11.0.2');
    const link: string = (await gate('GET', '/gate')).body.code.link;
    const code = link.split('/').at(-1)!;
    const scan = (value: string) => parent.get(`/portal/arrival?code=${value}`);
    const own = (await parent.get('/portal/me')).body.patients;
    const { patients } = (await scan(code)).body;
    expect(patients).toHaveLength(own.length);
    expect((await clinic.visitor().get(`/portal/arrival?code=${code}`)).status).toBe(401);

    const arrive = (pass: string, value = code) =>
      parent.post('/portal/arrive', { pass, code: value, doctorId: make.doctorId });
    const stranger = (await find((await patient()).phone)).patients[0].pass;
    expect((await arrive(stranger)).status).toBe(404);
    expect((await arrive(patients[0].pass, `${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`)).body.code).toBe(
      'gate_code_old',
    );
    expect((await arrive(patients[0].pass)).status).toBe(201);

    vi.setSystemTime(at(611));
    expect((await scan(code)).body.code).toBe('gate_code_old');
    expect((await gate('POST', '/gate/arrive', { pass: patients[0].pass })).body.code).toBe('gate_start_again');
    for (const wrong of ['1', '1.2.3', 'x'.repeat(40)]) expect((await scan(wrong)).body.code).toBe('gate_code_old');
  });

  it('P11-05 a code from a closed screen is worth nothing', async () => {
    const side = await newGate('Closed door');
    const link: string = (await gate('GET', '/gate', undefined, side)).body.code.link;
    await clinic.database.gate.updateMany({ where: { name: 'Closed door' }, data: { closedAt: new Date() } });
    const parent = await clinic.asParent();
    expect((await parent.get(`/portal/arrival?code=${link.split('/').at(-1)}`)).body.code).toBe('gate_code_old');
  });

  it('P11-06 follows one turn from the entrance to the end, without a name', async () => {
    const first = await make.waiting();
    const { phone } = await patient();
    const { pass } = (await find(phone)).patients[0];
    const ticket = (await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId })).body;
    const visitor = clinic.visitor('10.11.0.3');
    const read = async () => (await visitor.get(`/turns/${ticket.key}`)).body;
    expect(await read()).toMatchObject({ number: ticket.number, status: 'CHECKED_IN', before: 1 });
    expect(JSON.stringify(await read())).not.toContain('طفل');

    await make.step(doctor, first.visitId, 'WITH_DOCTOR');
    expect((await read()).before).toBe(0);
    await make.step(doctor, first.visitId, 'COMPLETED');
    const visitId = Number(ticket.key.split('.')[0]);
    await make.step(doctor, visitId, 'WITH_DOCTOR');
    expect(await read()).toMatchObject({ status: 'WITH_DOCTOR', turn: null });
    await make.step(doctor, visitId, 'COMPLETED');
    expect((await read()).status).toBe('COMPLETED');

    vi.setSystemTime(new Date(at(600).getTime() + 86_400_000));
    expect((await visitor.get(`/turns/${ticket.key}`)).status).toBe(404);
  });

  it('P11-06 a link cannot be guessed from another one', async () => {
    const { visitId } = await make.waiting();
    const { phone } = await patient();
    const { pass } = (await find(phone)).patients[0];
    const { key } = (await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId })).body;
    const mark = key.split('.')[1];
    for (const wrong of [`${visitId}.${mark}`, `${visitId}.`, `${visitId}`, `${visitId}.${'A'.repeat(22)}`])
      expect((await clinic.visitor().get(`/turns/${wrong}`)).status).toBe(404);
  });

  it('P11-06 tells a family with a long wait until when they may step out', async () => {
    for (let one = 0; one < 9; one++) await make.waiting();
    const { phone } = await patient();
    const { pass } = (await find(phone)).patients[0];
    const { turn, backBy } = (await gate('POST', '/gate/arrive', { pass, doctorId: make.doctorId })).body;
    expect(new Date(turn.from).getTime() - new Date(backBy).getTime()).toBe(15 * 60_000);
    expect(new Date(backBy).getTime()).toBeGreaterThan(at(620).getTime());
  });

  it('P11-07 shows reception one call until someone answers it', async () => {
    for (let press = 0; press < 3; press++)
      expect((await gate('POST', '/gate/call', { kind: 'NEW_FAMILY' })).status).toBe(204);
    await gate('POST', '/gate/call', { kind: 'HELP' });
    const { body: calls } = await desk.get('/gate-calls');
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ kind: 'NEW_FAMILY', gate: { name: 'Main door' } });
    expect((await doctor.get('/gate-calls')).status).toBe(403);
    for (const { id } of calls) expect((await desk.post(`/gate-calls/${id}/answer`)).status).toBe(204);
    expect((await desk.get('/gate-calls')).body).toEqual([]);
    expect((await desk.post('/gate-calls/999999/answer')).status).toBe(404);
  });
});
