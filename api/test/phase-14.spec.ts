import { addDays, momentAt } from '../src/common/clock.js';
import { checklist } from '../src/surgery/checklist.js';
import { type Client, TestClinic } from './client.js';
import { refill } from './database.setup.js';
import { Make } from './make.js';

describe('phase 14: surgery', () => {
  let clinic: TestClinic;
  let make: Make;
  let [desk, nurse, doctor, manager]: Client[] = [];
  let [rooms, plain, sided, scoped, second]: number[] = [];
  let theatres: number[];
  let monday: string;
  const at = (minute: number, day = monday) => momentAt(day, minute, clinic.config.timezone).toISOString();

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor, manager] = [
      await clinic.as('RECEPTION'),
      await clinic.as('NURSE'),
      await clinic.as('DOCTOR'),
      await clinic.as('MANAGER'),
    ];
    make = new Make(clinic, desk);
    await make.open();
    await (await clinic.as('OWNER')).patch('/clinic/settings', { patients: 'EVERYONE' });
    rooms = await make.line('departments', { nameAr: 'عمليات', nameEn: 'Theatres X', kind: 'THEATRE' });
    theatres = [];
    for (const name of ['A', 'B']) theatres.push(await make.line('theatres', { departmentId: rooms, name }));
    const add = (nameEn: string, over: object = {}) =>
      make.line('procedures', { nameAr: nameEn, nameEn, departmentId: rooms, minutes: 60, price: 5000, ...over });
    [plain, sided, scoped] = [await add('Plain'), await add('Sided', { hasSide: true }), await add('With a scope')];
    const scope = await make.line('equipment', { nameAr: 'منظار', nameEn: 'Scope X', count: 1 });
    await manager.put(`/procedures/${scoped}/equipment`, { equipmentIds: [scope] });
    const { id: _, username: __, ...copy } = await clinic.database.user.findUniqueOrThrow({ where: { id: 3 } });
    second = (await clinic.database.user.create({ data: { ...copy, username: 'surgeon.two', name: 'جراح ثان' } })).id;
    monday = make.day(1, 1);
  });
  afterAll(async () => {
    await clinic.close();
    await refill(process.env.DATABASE_URL!);
  });

  const ask = async (procedureId = plain, over: object = {}) => {
    const { id: patientId } = await make.adult();
    const answer = await doctor.post('/surgeries', { patientId, procedureId, surgeonId: 3, wantedBy: monday, ...over });
    expect(answer.status).toBe(201);
    return answer.body.id as number;
  };
  const version = async (id: number) => (await clinic.database.surgery.findUniqueOrThrow({ where: { id } })).version;
  const place = async (id: number, theatre: number, minute: number, day = monday) =>
    doctor.post(`/surgeries/${id}/place`, {
      theatreId: theatres[theatre],
      startsAt: at(minute, day),
      version: await version(id),
    });
  const step = async (client: Client, id: number, to: string, over: object = {}) =>
    client.post(`/surgeries/${id}/step`, { to, version: await version(id), ...over });
  const check = (id: number, items: readonly string[]) => nurse.post(`/surgeries/${id}/checks`, { items });

  it('P14-01 the checklist opens each door in its order', async () => {
    const { id: patientId } = await make.adult();
    const wrong = { patientId, surgeonId: 3, wantedBy: monday };
    expect((await doctor.post('/surgeries', { ...wrong, procedureId: sided })).body.fields).toEqual({ side: 'needed' });
    expect((await doctor.post('/surgeries', { ...wrong, procedureId: plain, side: 'LEFT' })).body.fields).toEqual({
      side: 'has_no_side',
    });

    const id = await ask();
    expect((await check(id, ['identity'])).body.code).toBe('check_not_open');
    expect((await place(id, 0, 500, addDays(monday, 7))).status).toBe(204);
    expect((await step(nurse, id, 'IN_THEATRE')).body.code).toBe('safety_first');
    expect((await check(id, checklist.SIGN_IN.slice(1))).status).toBe(204);
    expect((await step(nurse, id, 'IN_THEATRE')).body.code).toBe('safety_first');
    await check(id, checklist.SIGN_IN);
    expect((await check(id, checklist.TIME_OUT)).body.code).toBe('check_not_open');
    expect((await step(desk, id, 'IN_THEATRE')).status).toBe(403);
    expect((await step(nurse, id, 'IN_THEATRE')).status).toBe(204);
    expect((await check(id, checklist.SIGN_OUT)).body.code).toBe('check_not_open');
    await check(id, checklist.TIME_OUT);
    expect((await step(nurse, id, 'RECOVERY')).body.code).toBe('safety_first');
    await check(id, checklist.SIGN_OUT);
    expect((await step(nurse, id, 'RECOVERY')).status).toBe(204);
    expect((await step(nurse, id, 'COMPLETED', { report: 'x' })).status).toBe(403);
    expect((await step(doctor, id, 'COMPLETED')).body.fields).toEqual({ report: 'needed' });
    expect((await step(doctor, id, 'COMPLETED', { report: 'تمت' })).status).toBe(204);
    expect((await doctor.get(`/surgeries/${id}`)).body.report).toBe('تمت');
    expect((await desk.get(`/surgeries/${id}`)).body).not.toHaveProperty('report');
  });

  it('P14-02 nothing is booked twice', async () => {
    const [first, sameRoom, samePerson] = [await ask(), await ask(plain, { surgeonId: second }), await ask()];
    expect((await place(first, 0, 480)).status).toBe(204);
    // The first ends at 9:00, and cleaning takes twenty minutes more.
    expect((await place(sameRoom, 0, 550)).body.code).toBe('theatre_busy');
    expect((await place(sameRoom, 0, 560)).status).toBe(204);
    expect((await place(samePerson, 1, 500)).body.code).toBe('team_busy');
    expect((await place(samePerson, 1, 930)).body.code).toBe('theatre_closed');
    const [scopeOne, scopeTwo] = [await ask(scoped), await ask(scoped, { surgeonId: second })];
    expect((await place(scopeOne, 0, 700)).status).toBe(204);
    expect((await place(scopeTwo, 1, 720)).body.code).toBe('equipment_busy');
    expect((await place(scopeTwo, 1, 760)).status).toBe(204);
  });

  it('P14-02 two who book the same time together give one booking', async () => {
    const day = addDays(monday, 1);
    const ids = [await ask(), await ask(plain, { surgeonId: second }), await ask()];
    const answers = await Promise.all(ids.map((id) => place(id, 0, 600, day)));
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409, 409]);
  });

  it('P14-03 theatre time is not free for the clinic, and a visit is not free for the theatre', async () => {
    const day = make.day(1, 3);
    const [time] = await make.freeTimes(day);
    const minute = (new Date(time).getTime() - new Date(at(0, day)).getTime()) / 60_000;
    await clinic.database.theatre.updateMany({ data: { openMinute: 0, closeMinute: 1440 } });
    const { id: patientId } = await make.adult();
    const visit = await desk.post('/visits', { patientId, doctorId: 3, startsAt: time });
    expect(visit.status).toBe(201);
    expect((await place(await ask(), 0, minute, day)).body.code).toBe('team_busy');
    await clinic.database.visit.update({
      where: { id: visit.body.id },
      data: { status: 'CANCELLED', cancelReason: 'x', cancelledAt: new Date() },
    });
    expect((await place(await ask(), 0, minute, day)).status).toBe(204);
    expect(await make.freeTimes(day)).not.toContain(time);
    expect((await desk.post('/visits', { patientId, doctorId: 3, startsAt: time })).status).toBe(409);
    await clinic.database.theatre.updateMany({ data: { openMinute: 480, closeMinute: 960 } });
  });

  it('P14-07 a plan is saved whole or not at all', async () => {
    for (let count = 0; count < 5; count++)
      await ask(count % 2 ? plain : scoped, { surgeonId: count % 2 ? 3 : second });
    const plan = (await doctor.get('/surgeries/plan?days=7')).body;
    expect(plan.grade.placed).toBeGreaterThanOrEqual(5);
    expect(plan.grade.lateDays).toBeLessThanOrEqual(plan.plain.lateDays);
    type Place = { surgery: { id: number; version: number }; theatreId: number; startsAt: string; minutes: number };
    const choices = plan.places.map(({ surgery, theatreId, startsAt, minutes }: Place) => ({
      surgeryId: surgery.id,
      version: surgery.version,
      theatreId,
      startsAt,
      minutes,
    }));
    const ids = choices.map(({ surgeryId }: { surgeryId: number }) => surgeryId);
    const booked = () => clinic.database.surgery.count({ where: { id: { in: ids }, status: 'SCHEDULED' } });
    const broken = choices.map((one: object, index: number) =>
      index === choices.length - 1 ? { ...one, version: 99 } : one,
    );
    expect((await doctor.post('/surgeries/plan', { choices: broken })).status).toBe(409);
    expect(await booked()).toBe(0);
    expect((await doctor.post('/surgeries/plan', { choices })).status).toBe(204);
    expect(await booked()).toBe(ids.length);
    expect((await manager.get(`/surgeries/use?from=${monday}&to=${addDays(monday, 8)}`)).body).toHaveLength(2);
  });
});
