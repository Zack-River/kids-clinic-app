import { addDays, localDay } from '../src/common/clock.js';
import { lmsAt, percentile, valueAt, zScore } from '../src/growth/lms.js';
import { dueDoses, type PlannedDose } from '../src/vaccines/due.js';
import published from './cdc-published.json' with { type: 'json' };
import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

describe('P5-01 due dates', () => {
  const plan: PlannedDose[] = [60, 120, 180].map((age, index) => ({
    id: index + 1,
    vaccineId: 1,
    doseNumber: index + 1,
    dueAgeDays: age,
    minAgeDays: age,
    minGapDays: null,
  }));
  const given = (...days: string[]) => days.map((givenOn, index) => ({ vaccineId: 1, doseNumber: index + 1, givenOn }));
  const dates = (today: string, ...days: string[]) =>
    dueDoses('2026-01-01', today, plan, given(...days)).map(
      ({ doseNumber, dueOn, state }) => `${doseNumber} ${dueOn} ${state}`,
    );

  // Worked out by hand: day 60 after 1 January 2026 is 2 March, 120 is 1 May, 180 is 30 June.
  const cases: [string, string, string[], string[]][] = [
    ['a newborn', '2026-01-01', [], ['1 2026-03-02 later', '2 2026-05-01 later', '3 2026-06-30 later']],
    ['the day itself', '2026-03-02', [], ['1 2026-03-02 due', '2 2026-05-01 later', '3 2026-06-30 later']],
    ['the day after', '2026-03-03', [], ['1 2026-03-02 late', '2 2026-05-01 later', '3 2026-06-30 later']],
    ['on time so far', '2026-03-10', ['2026-03-02'], ['2 2026-05-01 later', '3 2026-06-30 later']],
    ['all given', '2026-08-01', ['2026-03-02', '2026-05-01', '2026-06-30'], []],
  ];
  it.each(cases)('P5-01 %s', (_, today, days, expected) => expect(dates(today, ...days)).toEqual(expected));

  it('P5-02 moves later doses after a late one', () => {
    // Given 20 April, so 28 days later is 18 May, not 1 May. The third keeps its own date.
    expect(dates('2026-04-21', '2026-04-20')).toEqual(['2 2026-05-18 later', '3 2026-06-30 later']);
    // Still missing on 10 July: the next ones cannot be earlier than 7 August and 4 September.
    expect(dates('2026-07-10')).toEqual(['1 2026-03-02 late', '2 2026-08-07 later', '3 2026-09-04 later']);
  });
});

describe('phase 5: vaccines, stock and growth', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let nurse: Client;
  let doctor: Client;
  let owner: Client;
  let today: string;
  let made = 0;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor, owner] = [
      await clinic.as('RECEPTION'),
      await clinic.as('NURSE'),
      await clinic.as('DOCTOR'),
      await clinic.as('OWNER'),
    ];
    make = new Make(clinic, desk);
    today = localDay(new Date(), clinic.config.timezone);
  });
  afterAll(() => clinic.close());

  const dose = (dueAgeDays: number, over: object = {}) => ({ dueAgeDays, minAgeDays: dueAgeDays, ...over });
  /** A vaccine of its own for each test, with doses at 60 and 120 days. */
  async function vaccine({ approve = true, doses = [dose(60), dose(120)] } = {}) {
    const name = `Test vaccine ${++made}`;
    const { id } = (await doctor.post('/vaccines', { name })).body;
    const version = { validFrom: '2025-01-01', source: 'Test', doses };
    expect((await doctor.put(`/vaccines/${id}/schedule`, version)).status).toBe(204);
    if (approve)
      expect((await doctor.post(`/vaccines/${id}/schedule/approve`, { validFrom: '2025-01-01' })).status).toBe(204);
    return { id: id as number, name };
  }
  const receive = async (vaccineId: number, count: number, expiresOn = addDays(today, 200)) =>
    (await nurse.post('/stock', { vaccineId, batchNumber: `B${++made}`, expiresOn, count })).body.id as number;
  const born = async (daysAgo: number) => (await make.patient({ birthDate: addDays(today, -daysAgo) })).id;
  const give = (patientId: number, batchId: number, doseNumber = 1) =>
    nurse.post(`/patients/${patientId}/vaccines`, { batchId, doseNumber });
  const stockOf = async (vaccineId: number) =>
    (await nurse.get('/stock')).body.find(({ id }: { id: number }) => id === vaccineId);

  it('P5-03 takes a given dose from stock and moves the card on', async () => {
    const { id, name } = await vaccine();
    const batch = await receive(id, 3);
    const patient = await born(100);
    expect((await give(patient, batch)).body).toMatchObject({ checked: true });
    expect((await stockOf(id)).usable).toBe(2);
    const card = (await nurse.get(`/patients/${patient}/vaccines`)).body;
    expect(card.given).toMatchObject([{ doseNumber: 1, givenOn: today, vaccine: { name } }]);
    // Day 120 of life is 20 days away, but 28 must pass after today's dose.
    expect(card.due.filter(({ vaccineId }: { vaccineId: number }) => vaccineId === id)).toMatchObject([
      { doseNumber: 2, dueOn: addDays(today, 28), state: 'later' },
    ]);
    expect((await give(patient, batch)).body.code).toBe('already_given');
    expect((await desk.post(`/patients/${patient}/vaccines`, { batchId: batch, doseNumber: 2 })).status).toBe(403);
  });

  it('P5-04 lets only one of six nurses take the last dose', async () => {
    const { id } = await vaccine();
    const batch = await receive(id, 1);
    const patients = await Promise.all(Array.from({ length: 6 }, () => born(70)));
    const answers = await Promise.all(patients.map((patient) => give(patient, batch)));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(answers.filter(({ body }) => body.code === 'batch_empty')).toHaveLength(5);
    expect((await stockOf(id)).usable).toBe(0);
  });

  it('P5-04 refuses an expired batch, and uses one on its last day', async () => {
    const { id } = await vaccine();
    const batch = await receive(id, 2, today);
    expect((await give(await born(70), batch)).status).toBe(201);
    await clinic.database.vaccineBatch.update({
      where: { id: batch },
      data: { expiresOn: new Date(addDays(today, -1)) },
    });
    expect((await give(await born(70), batch)).body.code).toBe('batch_expired');
    const past = { vaccineId: id, batchNumber: 'OLD', expiresOn: addDays(today, -1), count: 1 };
    expect((await nurse.post('/stock', past)).body.fields).toEqual({ expiresOn: 'in_the_past' });
  });

  it('P5-05 refuses a dose too early, too soon or out of order', async () => {
    const { id } = await vaccine();
    const batch = await receive(id, 5);
    const baby = await born(59);
    expect((await give(baby, batch)).body).toMatchObject({ code: 'too_early', details: { from: addDays(today, 1) } });
    const patient = await born(130);
    expect((await give(patient, batch, 2)).body.code).toBe('dose_before_missing');
    expect((await give(patient, batch, 3)).body.fields).toEqual({ doseNumber: 'not_in_schedule' });
    const copy = (doseNumber: number, givenOn: string) =>
      nurse.post(`/patients/${patient}/vaccines/elsewhere`, { vaccineId: id, doseNumber, givenOn });
    expect((await copy(1, addDays(today, -27))).status).toBe(201);
    expect((await give(patient, batch, 2)).body).toMatchObject({
      code: 'too_soon',
      details: { from: addDays(today, 1) },
    });
    await clinic.database.vaccination.updateMany({
      where: { patientId: patient },
      data: { givenOn: new Date(addDays(today, -28)) },
    });
    expect((await give(patient, batch, 2)).status).toBe(201);
  });

  it('P5-06 copies a dose given elsewhere without touching stock', async () => {
    const { id } = await vaccine();
    await receive(id, 4);
    const patient = await born(200);
    const copy = (givenOn: string) =>
      nurse.post(`/patients/${patient}/vaccines/elsewhere`, { vaccineId: id, doseNumber: 1, givenOn });
    expect((await copy(addDays(today, 1))).body.fields).toEqual({ givenOn: 'impossible' });
    expect((await copy(addDays(today, -201))).body.fields).toEqual({ givenOn: 'impossible' });
    expect((await copy(addDays(today, -130))).status).toBe(201);
    expect((await copy(addDays(today, -130))).body.code).toBe('already_given');
    expect((await stockOf(id)).usable).toBe(4);
    expect((await nurse.get(`/patients/${patient}/vaccines`)).body.given[0]).toMatchObject({
      givenElsewhere: true,
      batch: null,
    });
  });

  it('P5-07 returns a voided dose to stock and frees its number', async () => {
    const { id } = await vaccine();
    const batch = await receive(id, 2);
    const patient = await born(70);
    const first = (await give(patient, batch)).body.id;
    const cross = (body: object) => nurse.post(`/vaccinations/${first}/void`, body);
    expect((await cross({ version: 0 })).status).toBe(422);
    expect((await cross({ reason: 'Wrong patient', version: 4 })).status).toBe(409);
    expect((await cross({ reason: 'Wrong patient', version: 0 })).status).toBe(204);
    expect((await cross({ reason: 'Wrong patient', version: 1 })).body.code).toBe('already_closed');
    expect((await stockOf(id)).usable).toBe(2);
    expect((await give(patient, batch)).status).toBe(201);
    const { given } = (await nurse.get(`/patients/${patient}/vaccines`)).body;
    expect(given.map(({ voidReason }: { voidReason: string | null }) => voidReason)).toEqual(['Wrong patient', null]);
  });

  it('P5-08 lists exactly the late patients', async () => {
    const { id } = await vaccine();
    const copy = (patient: number, daysAgo: number) =>
      nurse.post(`/patients/${patient}/vaccines/elsewhere`, {
        vaccineId: id,
        doseNumber: 1,
        givenOn: addDays(today, -daysAgo),
      });
    const [notYet, dueToday, late, second, waiting, archived, old] = await Promise.all(
      [59, 60, 61, 300, 300, 300, 2500].map(born),
    );
    await copy(second, 200);
    await copy(waiting, 10); // Its second dose is over age, but only 10 days have passed since the first.
    await clinic.database.patient.update({ where: { id: archived }, data: { archivedAt: new Date() } });
    const list = async (more = '') => {
      const all = [];
      for (let page = 0; page < 20; page++) {
        const rows = (await desk.get(`/vaccines/late?vaccineId=${id}&page=${page}${more}`)).body;
        all.push(...rows);
        if (rows.length < 50) break;
      }
      return all;
    };
    const found = await list();
    const mine = found.filter(({ patientId }: { patientId: number }) =>
      [notYet, dueToday, late, second, waiting, archived, old].includes(patientId),
    );
    expect(mine.map((row: Record<string, unknown>) => [row.patientId, row.doseNumber, row.dueOn])).toEqual(
      [
        [second, 2, addDays(today, -172)], // 28 days after the first came before day 120 of life.
        [late, 1, addDays(today, -1)],
      ].sort((a, b) => String(a[2]).localeCompare(String(b[2]))),
    );
    expect(mine[0].phone).toMatch(/^\+?\d+$/);
    expect((await list('&underYears=10')).map(({ patientId }: { patientId: number }) => patientId)).toContain(old);
  });

  it('P5-08 agrees with every card', async () => {
    const plan = (await nurse.get('/vaccines')).body;
    const names = new Set(plan.map(({ name }: { name: string }) => name));
    const list: string[] = [];
    for (let page = 0; ; page++) {
      const rows = (await desk.get(`/vaccines/late?underYears=18&page=${page}`)).body;
      list.push(
        ...rows.map((row: Record<string, string>) => `${row.patientId} ${row.vaccine} ${row.doseNumber} ${row.dueOn}`),
      );
      if (rows.length < 50) break;
    }
    const cards: string[] = [];
    for (const { id } of await clinic.database.patient.findMany({
      where: { archivedAt: null },
      select: { id: true },
    })) {
      const { due } = (await nurse.get(`/patients/${id}/vaccines`)).body;
      for (const one of due)
        if (one.state === 'late' && names.has(one.vaccine))
          cards.push(`${id} ${one.vaccine} ${one.doseNumber} ${one.dueOn}`);
    }
    expect(list.length).toBeGreaterThan(5);
    expect(list.sort()).toEqual(cards.sort());
  });

  it('P5-09 ignores a schedule until it is approved, then closes it', async () => {
    const { id } = await vaccine({ approve: false });
    const patient = await born(300);
    const mine = async () =>
      (await nurse.get(`/patients/${patient}/vaccines`)).body.due.filter(
        ({ vaccineId }: { vaccineId: number }) => vaccineId === id,
      );
    expect(await mine()).toEqual([]);
    expect((await desk.get(`/vaccines/late?vaccineId=${id}`)).body).toEqual([]);
    expect((await give(patient, await receive(id, 1))).body.checked).toBe(false);

    const approve = (client: Client, validFrom = '2025-01-01') =>
      client.post(`/vaccines/${id}/schedule/approve`, { validFrom });
    expect((await approve(await clinic.as('MANAGER'))).status).toBe(403);
    expect((await approve(doctor)).status).toBe(204);
    expect(await mine()).toHaveLength(1);
    const version = (validFrom: string, doses: object[]) =>
      doctor.put(`/vaccines/${id}/schedule`, { validFrom, source: 'Test', doses });
    expect((await version('2025-01-01', [dose(10)])).body.code).toBe('already_approved');
    expect((await version(addDays(today, 10), [dose(10)])).status).toBe(204);
    expect((await approve(doctor, addDays(today, 10))).status).toBe(204);
    expect(await mine()).toHaveLength(1); // The new version starts in ten days.
    expect((await version('2025-06-01', [dose(20), dose(10)])).body.fields).toEqual({ doses: 'wrong_order' });
  });

  it('P5-10 receives, wastes and counts stock, and keeps each move', async () => {
    const { id } = await vaccine();
    const delivery = { vaccineId: id, batchNumber: 'SAME', expiresOn: addDays(today, 90), count: 10 };
    const batch = (await nurse.post('/stock', delivery)).body.id;
    expect((await nurse.post('/stock', { ...delivery, count: 5 })).body.id).toBe(batch);
    expect((await nurse.post('/stock', { ...delivery, expiresOn: addDays(today, 91) })).body.fields).toEqual({
      expiresOn: 'differs_from_batch',
    });
    const change = (body: object) => nurse.post(`/stock/${batch}/moves`, body);
    expect((await change({ reason: 'WASTED', count: 16, note: 'x' })).body).toMatchObject({
      code: 'not_enough',
      details: { left: 15 },
    });
    expect((await change({ reason: 'WASTED', count: 2 })).status).toBe(422);
    expect((await change({ reason: 'WASTED', count: 2, note: 'Broken' })).body).toEqual({ left: 13 });
    expect((await change({ reason: 'COUNTED', count: 12, note: 'Monthly count' })).body).toEqual({ left: 12 });
    expect((await change({ reason: 'COUNTED', count: 12, note: 'Again' })).body).toEqual({ left: 12 });
    const moves = (await nurse.get(`/stock/${batch}/moves`)).body;
    expect(moves.map(({ changeBy, reason }: Record<string, unknown>) => [changeBy, reason])).toEqual([
      [-1, 'COUNTED'],
      [-2, 'WASTED'],
      [5, 'RECEIVED'],
      [10, 'RECEIVED'],
    ]);
    expect((await desk.post('/stock', delivery)).status).toBe(403);
  });

  it('P5-11 matches the percentiles CDC publishes', async () => {
    const rows = await clinic.database.growthReference.findMany({ orderBy: { ageDays: 'asc' } });
    expect(published.length).toBeGreaterThan(70);
    for (const [indicator, sex, ageDays, ...expected] of published as [
      string,
      string,
      number,
      number,
      number,
      number,
    ][]) {
      const row = rows.find((one) => one.indicator === indicator && one.sex === sex && one.ageDays === ageDays)!;
      const lms = { ageDays, l: Number(row.l), m: Number(row.m), s: Number(row.s) };
      expected.forEach((value, index) => {
        const wanted = [3, 50, 97][index];
        expect(Math.abs(valueAt(lms, [-1.880794, 0, 1.880794][index]) - value)).toBeLessThan(0.006);
        expect(Math.abs(percentile(zScore(lms, value)) - wanted)).toBeLessThan(0.1);
      });
    }
  });

  it('P5-11 reads an age between two rows, and nothing outside the table', () => {
    const rows = [
      { ageDays: 0, l: 1, m: 4, s: 0.1 },
      { ageDays: 10, l: 1, m: 6, s: 0.1 },
    ];
    expect(lmsAt(rows, 5)?.m).toBe(5);
    expect(lmsAt(rows, 11)).toBeUndefined();
    expect([percentile(0), percentile(1.96), percentile(-1.96)].map((value) => value.toFixed(1))).toEqual([
      '50.0',
      '97.5',
      '2.5',
    ]);
    expect(zScore({ ageDays: 0, l: 0, m: 5, s: 0.1 }, 5)).toBe(0);
  });

  it('P5-12 places a point by the age and sex of the patient', async () => {
    // CDC's own example: a boy of 9.5 months at 9.7 kg is near the middle, z about 0.21.
    const birthDate = addDays(today, -Math.round(9.5 * 30.4375));
    const points = async (sex: string) => {
      const { visitId, patientId } = await make.waiting({ birthDate, sex });
      await nurse.put(`/visits/${visitId}/measurement`, { weightKg: 9.7 });
      const growth = (await nurse.get(`/patients/${patientId}/growth`)).body;
      expect(growth.source.name).toContain('CDC');
      return growth.charts.find(({ indicator }: { indicator: string }) => indicator === 'WEIGHT_FOR_AGE').points[0];
    };
    const [boy, girl] = [await points('MALE'), await points('FEMALE')];
    expect(boy.z).toBeCloseTo(0.21, 1);
    expect(boy).toMatchObject({ ageDays: 289, value: 9.7 });
    expect(girl.percentile).toBeGreaterThan(boy.percentile);
    expect((await desk.get('/patients/1/growth')).status).toBe(403);
  });

  it('P5-13 lists low, expiring and expired stock', async () => {
    const { id } = await vaccine();
    const [soon, good] = [await receive(id, 2, addDays(today, 20)), await receive(id, 9)];
    expect(await stockOf(id)).toMatchObject({
      usable: 11,
      low: false,
      batches: [
        { id: soon, state: 'expiring' },
        { id: good, state: 'good' },
      ],
    });
    await clinic.database.vaccineBatch.update({
      where: { id: good },
      data: { expiresOn: new Date(addDays(today, -3)) },
    });
    expect(await stockOf(id)).toMatchObject({
      usable: 2,
      low: true,
      batches: [{ id: good, state: 'expired' }, { id: soon }],
    });
    await owner.patch('/clinic/settings', { low_stock: 1 });
    expect((await stockOf(id)).low).toBe(false);
    await owner.patch('/clinic/settings', { low_stock: 5 });
  });
});
