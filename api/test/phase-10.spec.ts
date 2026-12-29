import { addDays, localDay, momentAt } from '../src/common/clock.js';
import { DayService } from '../src/day/day.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

/** Ten in the morning today, whatever the real time is, so a test at midnight finds the same clinic. */
describe('phase 10: a clinic that thinks ahead', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let doctor: Client;
  let nurse: Client;
  let owner: Client;
  const zone = () => clinic.config.timezone;
  let today: string;
  let usualHours: Awaited<ReturnType<typeof clinic.database.doctorHour.findMany>>;
  const at = (minute: number) => momentAt(today, minute, zone());

  beforeAll(async () => {
    clinic = await TestClinic.open();
    today = localDay(new Date(), zone());
    vi.useFakeTimers({ toFake: ['Date'], now: at(600) });
    [desk, doctor, nurse, owner] = [
      await clinic.as('RECEPTION'),
      await clinic.as('DOCTOR'),
      await clinic.as('NURSE'),
      await clinic.as('OWNER'),
    ];
    make = new Make(clinic, desk);
    const hours = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      startMinute: 540,
      endMinute: 900,
      slotMinutes: 15,
    }));
    usualHours = await clinic.database.doctorHour.findMany({ where: { doctorId: make.doctorId } });
    await clinic.database.doctorHour.deleteMany({ where: { doctorId: make.doctorId } });
    await clinic.database.doctorHour.createMany({ data: hours.map((hour) => ({ ...hour, doctorId: make.doctorId })) });
  });
  afterAll(async () => {
    vi.useRealTimers();
    // The other files share this clinic.
    await clinic.database.doctorHour.deleteMany({ where: { doctorId: make.doctorId } });
    await clinic.database.doctorHour.createMany({ data: usualHours });
    await clinic.close();
  });
  beforeEach(async () => {
    await clinic.database.visit.updateMany({
      where: { status: { in: ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'] } },
      data: { status: 'NO_SHOW' },
    });
    clinic.app.get(DayService).changed();
  });

  let numbers = 200;
  const visit = async (minute: number, over: Partial<Prisma.VisitUncheckedCreateInput> = {}) => {
    const patient = await make.patient();
    const row = await clinic.database.visit.create({
      data: {
        patientId: patient.id,
        doctorId: make.doctorId,
        createdById: 5,
        startsAt: at(minute),
        endsAt: at(minute + 15),
        createdAt: at(0),
        ...over,
      },
    });
    return { ...patient, visitId: row.id };
  };
  const waiting = (minute: number, over = {}) =>
    visit(minute, {
      status: 'CHECKED_IN',
      checkedInAt: at(minute),
      queueDate: new Date(today),
      queueNumber: ++numbers,
      ...over,
    });

  it('P10-08 the waiting-room screen and the staff see the same turns, in order', async () => {
    await waiting(560, { status: 'WITH_DOCTOR', calledAt: at(595) });
    const [first, second] = [await waiting(570), await waiting(580)];
    const board = (await clinic.visitor().get('/queue')).body;
    expect(board.waiting).toHaveLength(2);
    const [one, two] = board.waiting.map(({ turn }: { turn: { from: string; to: string } }) => turn);
    expect(Date.parse(one.from)).toBeGreaterThanOrEqual(Date.now());
    expect(Date.parse(two.to)).toBeGreaterThan(Date.parse(one.to));
    expect(JSON.stringify(board)).not.toContain('مولد');

    const days = (await desk.get('/day')).body;
    const mine = days.find(({ doctor }: { doctor: { id: number } }) => doctor.id === make.doctorId);
    expect(mine.people.map(({ visitId }: { visitId: number }) => visitId).slice(1)).toEqual([
      first.visitId,
      second.visitId,
    ]);
    expect(mine.people[1].turn.from).toBe(one.from);
    expect(mine.people[0].turn).toBeNull();
    expect(Date.parse(mine.closesAt)).toBe(at(900).getTime());
  });

  it('P10-08 a parent sees the turn of their own patients only', async () => {
    const own = await waiting(570);
    await waiting(575);
    const { phone } = await clinic.database.guardian.findUniqueOrThrow({ where: { id: own.guardianId } });
    const { code } = (await desk.post(`/guardians/${own.guardianId}/portal-code`)).body;
    const parent = clinic.visitor('10.10.0.1');
    expect((await parent.post('/portal/sign-in', { phone, code })).status).toBe(204);
    const { body } = await parent.get('/portal/today');
    expect(body.map(({ visitId }: { visitId: number }) => visitId)).toEqual([own.visitId]);
    expect(body[0].turn).toMatchObject({ from: expect.any(String), to: expect.any(String) });
    expect((await parent.get('/day')).status).toBe(403);
  });

  it('P10-06 a doctor who is behind gets a better plan, and it is saved all or none', async () => {
    await waiting(480, { status: 'WITH_DOCTOR', calledAt: at(590) });
    for (let index = 0; index < 6; index++) await waiting(485 + index);
    const later = [];
    for (let index = 0; index < 8; index++) later.push(await visit(660 + index * 15));
    clinic.app.get(DayService).changed();

    const [plan] = (await desk.get('/day/plans')).body;
    expect(plan.after.waiting).toBeLessThan(plan.before.waiting);
    expect(plan.moves.length).toBeGreaterThan(0);
    expect(plan.moves[0].guardian.phone).toMatch(/^\+/);
    const moves = plan.moves.map((move: { visitId: number; version: number; newStartsAt: string }) => ({
      visitId: move.visitId,
      version: move.version,
      startsAt: move.newStartsAt,
    }));

    // Two people press the button: the second finds everything already moved, and changes nothing.
    const wrong = moves.map((move: object, index: number) => (index ? move : { ...move, version: 9 }));
    expect((await desk.post('/visits/move-all', { moves: wrong })).status).toBe(409);
    expect((await clinic.database.visit.findUniqueOrThrow({ where: { id: moves.at(-1).visitId } })).version).toBe(0);
    expect((await desk.post('/visits/move-all', { moves })).status).toBe(204);
    expect((await desk.post('/visits/move-all', { moves })).status).toBe(409);

    const saved = await clinic.database.visit.findMany({
      where: { id: { in: later.map(({ visitId }) => visitId) } },
      orderBy: { startsAt: 'asc' },
    });
    for (const [index, one] of saved.entries())
      if (index) expect(one.startsAt.getTime()).toBeGreaterThanOrEqual(saved[index - 1].endsAt.getTime());
    const logged = await clinic.database.auditLog.count({ where: { action: 'moved', subjectId: moves[0].visitId } });
    expect(logged).toBe(1);
  });

  it('P10-06 refuses a time that is taken, another day, and the same visit twice', async () => {
    const [one, two] = [await visit(700), await visit(715)];
    const move = (visitId: number, startsAt: Date) => ({ visitId, version: 0, startsAt });
    const send = (...moves: object[]) => desk.post('/visits/move-all', { moves });
    expect((await send(move(one.visitId, at(715)))).body.code).toBe('time_taken');
    expect((await send(move(one.visitId, new Date(at(700).getTime() + 86_400_000)))).body.code).toBe('another_day');
    expect((await send(move(one.visitId, at(730)), move(one.visitId, at(745)))).status).toBe(422);
    // Changing places is fine, because the times are compared after both have moved.
    expect((await send(move(one.visitId, at(715)), move(two.visitId, at(700)))).status).toBe(204);
    expect((await nurse.post('/visits/move-all', { moves: [move(one.visitId, at(800))] })).status).toBe(403);
  });

  it('P10-07 the best times come first, and one extra patient fits beside a taken time', async () => {
    for (const minute of [660, 675, 690]) await visit(minute);
    const { times, now } = (await desk.get(`/day/fits?doctorId=${make.doctorId}&day=${today}`)).body;
    expect(now.ownWait).toBeLessThan(5);
    expect(times[0].isTaken).toBe(false);
    const taken = times.find(({ startsAt }: { startsAt: string }) => Date.parse(startsAt) === at(675).getTime());
    expect(taken.isTaken).toBe(true);
    expect(taken.addedWait).toBeGreaterThan(times[0].addedWait);

    const book = async (isExtra?: boolean) => {
      const patientId = (await make.patient()).id;
      return desk.post('/visits', { patientId, doctorId: make.doctorId, startsAt: at(675).toISOString(), isExtra });
    };
    expect((await book()).body.code).toBe('time_taken');
    expect((await book(true)).status).toBe(201);
    expect((await book(true)).body.code).toBe('time_taken');
  });

  it('P10-07 a day off has no best times', async () => {
    const day = addDays(today, 3);
    const absence = await owner.post(`/doctors/${make.doctorId}/absences`, { startsOn: day, endsOn: day });
    expect((await desk.get(`/day/fits?doctorId=${make.doctorId}&day=${day}`)).body).toEqual({ times: [], now: null });
    await owner.send('DELETE', `/absences/${absence.body.id}`);
  });

  it('P10-02 the owner sees how close the predictions came', async () => {
    const quality = (await owner.get('/day/quality')).body;
    expect(quality).toHaveProperty('turns');
    expect(quality).toHaveProperty('missed');
    expect((await desk.get('/day/quality')).status).toBe(403);
  });

  const vaccine = async (name: string, isLive: boolean, doses: object[]) => {
    const { id } = (await doctor.post('/vaccines', { name, isLive })).body;
    await doctor.put(`/vaccines/${id}/schedule`, { validFrom: '2025-01-01', source: 'Test', doses });
    await doctor.post(`/vaccines/${id}/schedule/approve`, { validFrom: '2025-01-01' });
    return id as number;
  };

  it('P10-10 plans a late patient around ages, gaps, live vaccines and closed days', async () => {
    await clinic.database.vaccine.updateMany({ data: { isActive: false } });
    const dead = await vaccine('Plan inactivated', false, [
      { dueAgeDays: 60, minAgeDays: 60 },
      { dueAgeDays: 120, minAgeDays: 120, minGapDays: 30 },
    ]);
    const live = await vaccine('Plan live', true, [{ dueAgeDays: 90, minAgeDays: 90 }]);
    const other = await vaccine('Plan live before', true, [{ dueAgeDays: 10, minAgeDays: 10 }]);
    const patient = await make.patient({ birthDate: addDays(today, -400) });
    await nurse.post(`/patients/${patient.id}/vaccines/elsewhere`, {
      vaccineId: other,
      doseNumber: 1,
      givenOn: addDays(today, -10),
    });
    await nurse.post('/stock', { vaccineId: live, batchNumber: 'P-1', expiresOn: addDays(today, 15), count: 5 });
    await nurse.post('/stock', { vaccineId: live, batchNumber: 'P-2', expiresOn: addDays(today, 90), count: 5 });

    const plan = (await nurse.get(`/patients/${patient.id}/vaccines/plan`)).body;
    const seen = plan.visits.map(({ on, doses }: { on: string; doses: { vaccineId: number; batch: string }[] }) => [
      on,
      doses.map(({ vaccineId, batch }) => [vaccineId, batch]),
    ]);
    // Live again 28 days after the last one. The second dose joins neither: it needs 30.
    expect(seen[0]).toEqual([today, [[dead, null]]]);
    const rest = plan.visits.slice(1).flatMap(({ doses }: { doses: { vaccineId: number }[] }) => doses);
    expect(rest.map(({ vaccineId }: { vaccineId: number }) => vaccineId).toSorted()).toEqual([dead, live].toSorted());
    expect(plan).toMatchObject({ isProven: true, plainVisits: 3 });
    expect(plan.visits).toHaveLength(2);
    expect(plan.visits[1].on).toBe(addDays(today, 30));
    expect(rest.find(({ vaccineId }: { vaccineId: number }) => vaccineId === live)).toMatchObject({ batch: 'P-2' });

    const [batch] = await clinic.database.vaccineBatch.findMany({ where: { vaccineId: live } });
    const early = await nurse.post(`/patients/${patient.id}/vaccines`, { batchId: batch.id, doseNumber: 1 });
    expect(early.body).toMatchObject({ code: 'live_too_close', details: { from: addDays(today, 18) } });
    await clinic.database.vaccine.updateMany({ data: { isActive: true } });
  });

  it('P10-11 two live vaccines go on one day, or four weeks apart', async () => {
    const [one, two] = [
      await vaccine('Live one', true, [{ dueAgeDays: 1, minAgeDays: 1 }]),
      await vaccine('Live two', true, [{ dueAgeDays: 1, minAgeDays: 1 }]),
    ];
    const batch = (
      await nurse.post('/stock', { vaccineId: two, batchNumber: 'L', expiresOn: addDays(today, 90), count: 9 })
    ).body.id;
    const after = async (days: number) => {
      const patient = await make.patient({ birthDate: addDays(today, -400) });
      const givenOn = addDays(today, -days);
      await nurse.post(`/patients/${patient.id}/vaccines/elsewhere`, { vaccineId: one, doseNumber: 1, givenOn });
      return (await nurse.post(`/patients/${patient.id}/vaccines`, { batchId: batch, doseNumber: 1 })).status;
    };
    expect([await after(0), await after(1), await after(27), await after(28)]).toEqual([201, 409, 409, 201]);
  });

  it('P10-12 a patient who leaves the growth curve is on the list', async () => {
    const patient = await make.patient({ birthDate: addDays(today, -900) });
    const weights = [12.8, 12.6, 12.3, 12, 11.6];
    for (const [index, weightKg] of weights.entries()) {
      const startsAt = momentAt(addDays(today, -240 + index * 55), 700, zone());
      await clinic.database.visit.create({
        data: {
          patientId: patient.id,
          doctorId: make.doctorId,
          createdById: 5,
          status: 'COMPLETED',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 900_000),
          completedAt: startsAt,
          measurement: { create: { weightKg, takenById: 4 } },
        },
      });
    }
    const found = (await nurse.get('/warnings/growth')).body;
    const mine = found.find((one: { patient: { id: number } }) => one.patient.id === patient.id);
    expect(mine).toMatchObject({ indicator: 'WEIGHT_FOR_AGE', isFall: true, points: 5 });
    expect(mine.from).toBeGreaterThan(mine.to + 20);
  });

  it('P10-13 a rise in one illness is found, however it was typed', async () => {
    const write = async (label: string, daysAgo: number) => {
      const startsAt = momentAt(addDays(today, -daysAgo), 700, zone());
      const patient = await clinic.database.patient.findFirstOrThrow();
      await clinic.database.visit.create({
        data: {
          patientId: patient.id,
          doctorId: make.doctorId,
          createdById: 5,
          status: 'COMPLETED',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 900_000),
          completedAt: startsAt,
          consultation: {
            create: { doctorId: make.doctorId, signedAt: startsAt, diagnoses: { create: { position: 1, label } } },
          },
        },
      });
    };
    for (let index = 0; index < 48; index++) await write('برد عادي', 8 + (index % 48));
    for (let index = 0; index < 5; index++) await write('التهاب فيروسي أ', 1 + index);
    for (let index = 0; index < 4; index++) await write('التهابٌ فيروسي ا', 1 + index);
    const { rises } = (await doctor.get('/warnings/illness')).body;
    expect(rises.map(({ recent }: { recent: number }) => recent)).toContain(9);
  });

  it('P10-14 the vaccines that will run short come first', async () => {
    const id = await vaccine('Short vaccine', false, [{ dueAgeDays: 100, minAgeDays: 100 }]);
    for (let index = 0; index < 12; index++) await make.patient({ birthDate: addDays(today, -95 + index) });
    const { comes, vaccines } = (await nurse.get('/warnings/vaccines')).body;
    const chances = vaccines.map(({ shortChance }: { shortChance: number }) => shortChance);
    expect(chances).toEqual(chances.toSorted((one: number, two: number) => two - one));
    const short = vaccines.find((one: { id: number }) => one.id === id);
    expect(short.usable).toBe(0);
    expect(short.due).toBeGreaterThanOrEqual(12);
    // Nothing is in the fridge, so it runs short as soon as one patient comes.
    expect(short.shortChance).toBeCloseTo(1 - (1 - comes) ** short.due, 1);
    expect(short.order).toBeGreaterThan(0);
  });

  it('P10-15 each role reaches only the warnings of its work', async () => {
    const codes = async (client: Client) =>
      Promise.all(['growth', 'illness', 'vaccines'].map(async (one) => (await client.get(`/warnings/${one}`)).status));
    expect(await codes(desk)).toEqual([403, 403, 403]);
    expect(await codes(nurse)).toEqual([200, 403, 200]);
    expect(await codes(doctor)).toEqual([200, 200, 403]);
    expect(await codes(clinic.visitor())).toEqual([401, 401, 401]);
  });
});
