import { randomUUID } from 'node:crypto';
import { addDays, localDay, momentAt } from '../src/common/clock.js';
import { toCsv } from '../src/reports/csv.js';
import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

describe('phase 6: money and reports', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let owner: Client;
  let today: string;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, owner] = [await clinic.as('RECEPTION'), await clinic.as('OWNER')];
    make = new Make(clinic, desk);
    today = localDay(new Date(), clinic.config.timezone);
  });
  afterAll(() => clinic.close());

  const pay = (visitId: number, amount: number, over: object = {}) =>
    desk.post(`/visits/${visitId}/payments`, { amount, method: 'CASH', requestKey: randomUUID(), ...over });
  const refund = (id: number, requestKey = randomUUID()) =>
    desk.post(`/payments/${id}/refund`, { note: 'Changed their mind', requestKey });
  /** A waiting patient whose visit costs this much. */
  async function visit(fee = 300): Promise<number> {
    const { id } = await make.patient();
    return (await desk.post('/visits/walk-in', { patientId: id, doctorId: make.doctorId, fee })).body.id;
  }

  it('P6-01 adds part payments up to the fee and never past it', async () => {
    const id = await visit(300);
    expect((await pay(id, 100.5)).status).toBe(201);
    expect((await pay(id, 199.51)).body).toMatchObject({ code: 'more_than_left', details: { left: 199.5 } });
    expect((await pay(id, 199.5, { method: 'CARD' })).status).toBe(201);
    expect((await pay(id, 0.01)).body.code).toBe('more_than_left');
    expect((await desk.get(`/visits/${id}/payments`)).body).toMatchObject({ fee: 300, paid: 300, left: 0 });
    expect((await pay(id, -5)).status).toBe(422);
    expect((await pay(id, 1.005)).status).toBe(422);
  });

  it('P6-01 holds when two desks take the last part at once', async () => {
    const id = await visit(100);
    const answers = await Promise.all(Array.from({ length: 5 }, () => pay(id, 60)));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    expect((await desk.get(`/visits/${id}/payments`)).body.left).toBe(40);
  });

  it('P6-02 takes a repeated payment once', async () => {
    const id = await visit(500);
    const requestKey = randomUUID();
    const answers = await Promise.all(Array.from({ length: 4 }, () => pay(id, 200, { requestKey })));
    expect(new Set(answers.map(({ status, body }) => `${status} ${body.id}`)).size).toBe(1);
    expect((await desk.get(`/visits/${id}/payments`)).body).toMatchObject({ paid: 200, payments: [{ amount: 200 }] });
    expect((await pay(id, 150, { requestKey })).body.code).toBe('key_used');
  });

  it('P6-03 refunds with a new row, once, and leaves the first receipt as it was', async () => {
    const id = await visit(300);
    const payment = (await pay(id, 300)).body.id;
    const before = (await desk.get(`/payments/${payment}/receipt`)).body;
    const answers = await Promise.all([refund(payment), refund(payment)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    const back = answers.find(({ status }) => status === 201)!.body.id;
    expect((await refund(back)).body.code).toBe('is_a_refund');
    expect((await desk.get(`/payments/${payment}/receipt`)).body).toEqual({ ...before, refunded: true });
    const { payments, paid } = (await desk.get(`/visits/${id}/payments`)).body;
    expect([paid, payments.map(({ amount }: { amount: number }) => amount)]).toEqual([0, [300, -300]]);
    expect((await pay(id, 300)).status).toBe(201);
  });

  it('P6-04 prints everything a receipt needs', async () => {
    const id = await visit(300);
    await pay(id, 100);
    const second = (await pay(id, 50, { method: 'WALLET', note: 'From the father' })).body.id;
    const receipt = (await desk.get(`/payments/${second}/receipt`)).body;
    expect(receipt).toMatchObject({
      id: second,
      amount: 50,
      paidSoFar: 150,
      method: 'WALLET',
      visit: { id, fee: 300 },
    });
    expect(receipt.clinic.clinic_name).toBeTruthy();
    expect(receipt.visit.patient.fullName).toBeTruthy();
    expect(receipt.visit.doctor.name).toBeTruthy();
    expect(receipt.takenBy.name).toBeTruthy();
    expect(receipt.paidAt).toBeTruthy();
  });

  it('P6-05 adds other income and costs, and crosses them out only with a reason', async () => {
    const entry = { type: 'EXPENSE', title: 'Gloves', amount: 120, entryDate: today };
    const { id } = (await owner.post('/ledger', entry)).body;
    expect((await owner.post(`/ledger/${id}/void`)).body.fields).toHaveProperty('reason');
    expect((await owner.post(`/ledger/${id}/void`, { reason: 'Typed twice' })).status).toBe(204);
    expect((await owner.post(`/ledger/${id}/void`, { reason: 'Again' })).body.code).toBe('already_closed');
    const list = (await owner.get('/ledger')).body;
    expect(list.find((row: { id: number }) => row.id === id)).toMatchObject({ amount: 120, voidReason: 'Typed twice' });
    expect((await desk.post('/ledger', entry)).status).toBe(403);
  });

  it('P6-06 adds up days and months, by the clinic clock', async () => {
    // A quiet month of its own, so every expected total is known.
    const zone = clinic.config.timezone;
    const at = async (day: string, minute: number, amount: number) =>
      clinic.database.payment.create({
        data: {
          visitId: await visit(1000),
          amount,
          method: 'CASH',
          requestKey: randomUUID(),
          takenById: 5,
          paidAt: momentAt(day, minute, zone),
        },
      });
    // Cairo is ahead of UTC, so these two minutes are the same day in UTC but not at the clinic.
    await at('2025-07-09', 1439, 100.1);
    await at('2025-07-10', 1, 200.2);
    await at('2025-07-31', 1430, 50);
    await owner.post('/ledger', { type: 'INCOME', title: 'Course', amount: 40, entryDate: '2025-07-10' });
    await owner.post('/ledger', { type: 'EXPENSE', title: 'Rent', amount: 90.3, entryDate: '2025-07-10' });
    const july = (await owner.get('/reports/money?from=2025-07-01&to=2025-07-31')).body;
    expect(july.total).toEqual({ taken: 350.3, refunded: 0, income: 40, expenses: 90.3, net: 300 });
    expect(july.days).toHaveLength(31);
    expect(july.days[8]).toMatchObject({ day: '2025-07-09', taken: 100.1, net: 100.1 });
    expect(july.days[9]).toMatchObject({ day: '2025-07-10', taken: 200.2, net: 149.9 });
    expect((await owner.get('/reports/money?from=2025-08-01&to=2025-08-31')).body.total.net).toBe(0);
  });

  it('P6-06 agrees with the rows themselves', async () => {
    const id = await visit(80);
    const payment = (await pay(id, 80)).body.id;
    await refund(payment);
    const report = (await owner.get('/reports/money')).body;
    const rows = await clinic.database.payment.findMany({
      where: { paidAt: { gte: momentAt(`${today.slice(0, 8)}01`, 0, clinic.config.timezone) } },
    });
    const sum = (sign: number) =>
      rows
        .map(({ amount }) => Math.round(Number(amount) * 100) * sign)
        .filter((value) => value > 0)
        .reduce((a, b) => a + b, 0) / 100;
    expect([report.total.taken, report.total.refunded]).toEqual([sum(1), sum(-1)]);
    const methods = Object.values(report.byMethod as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(methods).toBeCloseTo(sum(1) - sum(-1), 2);
    expect((await owner.get('/reports/money?from=2025-02-01&to=2025-01-01')).body.fields).toEqual({
      to: 'ends_before_start',
    });
    expect((await owner.get('/reports/money?from=2023-02-01&to=2025-01-01')).body.fields).toEqual({ to: 'too_long' });
  });

  it('P6-07 makes an Excel file that reads Arabic and runs no formula', async () => {
    expect(toCsv([['=1+1', '+2', '-3', '@x', '\tx', 'a "b", c', -5]])).toBe(
      `\uFEFF"'=1+1","'+2","'-3","'@x","'\tx","a ""b"", c",-5\r\n`,
    );
    const title = '=HYPERLINK("http://x")';
    await owner.post('/ledger', { type: 'EXPENSE', title, amount: 7, entryDate: '2025-05-05' });
    const file = await owner.get('/reports/money.csv?from=2025-05-01&to=2025-05-31');
    expect(file.headers['content-type']).toContain('text/csv');
    expect(file.headers['content-disposition']).toContain('money-2025-05-01-2025-05-31.csv');
    expect(file.raw.startsWith('\uFEFF"اليوم"')).toBe(true);
    expect(file.raw).toContain(`2025-05-05","مصروف","'=HYPERLINK(""http://x"")","",-7`);
  });

  it('P6-08 shows no money to doctors and nurses', async () => {
    const id = await visit();
    const payment = (await pay(id, 10)).body.id;
    for (const role of ['DOCTOR', 'NURSE'] as const) {
      const client = await clinic.as(role);
      for (const path of [
        `/visits/${id}/payments`,
        `/payments/${payment}/receipt`,
        '/money/balances',
        '/ledger',
        '/reports/money',
        '/reports/money.csv',
        '/reports/dashboard',
      ]) {
        expect([role, path, (await client.get(path)).status]).toEqual([role, path, 403]);
      }
      expect((await client.get(`/visits/${id}`)).body).not.toHaveProperty('fee');
      expect(JSON.stringify((await client.get('/visits')).body)).not.toContain('"fee"');
    }
    expect((await desk.get('/reports/money')).status).toBe(403);
  });

  it('P6-09 counts visits, missed visits, waiting and income', async () => {
    // A day long ago with nothing else on it.
    const day = '2025-03-12';
    const zone = clinic.config.timezone;
    const put = async (status: 'COMPLETED' | 'NO_SHOW', waitMinutes?: number) => {
      const id = await visit(0);
      const startsAt = momentAt(day, 700, zone);
      const called =
        waitMinutes === undefined
          ? {}
          : { checkedInAt: startsAt, calledAt: new Date(startsAt.getTime() + waitMinutes * 60_000) };
      await clinic.database.visit.update({
        where: { id },
        data: {
          status,
          completedAt: status === 'COMPLETED' ? startsAt : null,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 900_000),
          ...called,
        },
      });
    };
    await put('COMPLETED', 10);
    await put('COMPLETED', 25);
    await put('COMPLETED', 10);
    await put('NO_SHOW');
    const board = (await owner.get(`/reports/dashboard?from=${addDays(day, -2)}&to=${day}`)).body;
    expect(board).toMatchObject({ seen: 3, missed: 1, missedRate: 25, averageWait: 15 });
    expect(board.days).toEqual([
      { day: '2025-03-10', seen: 0, missed: 0, cancelled: 0 },
      { day: '2025-03-11', seen: 0, missed: 0, cancelled: 0 },
      { day, seen: 3, missed: 1, cancelled: 0 },
    ]);
    const before = (await owner.get('/reports/dashboard')).body;
    await pay(await visit(70), 70);
    const after = (await owner.get('/reports/dashboard')).body;
    expect(after.incomeToday - before.incomeToday).toBeCloseTo(70, 2);
    expect(after.today.CHECKED_IN - before.today.CHECKED_IN).toBe(1);
    expect(after.days).toHaveLength(30);
  });

  it('P6-11 compares a period with the same number of days before it', async () => {
    const zone = clinic.config.timezone;
    const put = async (day: string, amount: number) => {
      const id = await visit(amount);
      const startsAt = momentAt(day, 700, zone);
      const endsAt = new Date(startsAt.getTime() + 900_000);
      await clinic.database.visit.update({
        where: { id },
        data: { status: 'COMPLETED', startsAt, endsAt, checkedInAt: startsAt, calledAt: endsAt, completedAt: endsAt },
      });
      await clinic.database.payment.create({
        data: { visitId: id, amount, method: 'CASH', requestKey: randomUUID(), takenById: 1, paidAt: startsAt },
      });
    };
    await put('2025-02-01', 100);
    await put('2025-02-03', 80);
    await put('2025-02-04', 40);
    const { before, ...now } = (await owner.get('/reports/dashboard?from=2025-02-03&to=2025-02-04')).body;
    expect(now).toMatchObject({ seen: 2, income: 120, averageWait: 15 });
    expect(before).toEqual({
      from: '2025-02-01',
      to: '2025-02-02',
      seen: 1,
      missed: 0,
      cancelled: 0,
      missedRate: 0,
      averageWait: 15,
      income: 100,
    });

    const report = (await owner.get('/reports/doctors?from=2025-02-01&to=2025-02-04')).body;
    expect(report.doctors.find(({ id }: { id: number }) => id === make.doctorId)).toMatchObject({
      seen: 3,
      missed: 0,
      income: 220,
      averageWait: 15,
      averageVisit: 0,
    });
    // 700 minutes after midnight is 11:40. The three days were a Saturday, a Monday and a Tuesday.
    expect(report.hours[11]).toBe(3);
    expect(report.weekdays).toEqual([0, 1, 1, 0, 0, 0, 1]);
  });

  it('P6-12 lists what is still owed, and nothing that is paid or did not happen', async () => {
    const startsAt = momentAt('2025-01-15', 700, clinic.config.timezone);
    const put = async (fee: number, paid: number, status: 'COMPLETED' | 'CANCELLED' = 'COMPLETED') => {
      const id = await visit(fee);
      if (paid) await pay(id, paid);
      await clinic.database.visit.update({
        where: { id },
        data: {
          status,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 900_000),
          completedAt: status === 'COMPLETED' ? startsAt : null,
          cancelledAt: status === 'CANCELLED' ? startsAt : null,
          cancelReason: status === 'CANCELLED' ? 'Test' : null,
        },
      });
      return id;
    };
    const [part, none] = [await put(300, 120.5), await put(200, 0)];
    await put(150, 150);
    await put(90, 0, 'CANCELLED');
    const report = (await owner.get('/reports/owed?from=2025-01-15&to=2025-01-15')).body;
    expect(report).toMatchObject({ count: 2, total: 379.5 });
    expect(report.visits.map(({ id, paid, left }: Record<string, number>) => ({ id, paid, left }))).toEqual([
      { id: part, paid: 120.5, left: 179.5 },
      { id: none, paid: 0, left: 200 },
    ]);
    expect(report.visits[0].guardian.phone).toMatch(/^\+/);
  });

  it('P6-13 shows what each member of staff did', async () => {
    const mine = async () => {
      const { id } = (await desk.get('/auth/me')).body;
      return (await owner.get('/reports/team')).body.staff.find((one: { id: number }) => one.id === id);
    };
    const before = await mine();
    const paid = (await pay(await visit(100), 100)).body.id;
    expect((await refund(paid)).status).toBe(201);
    const after = await mine();
    expect(after.taken - before.taken).toBeCloseTo(100, 2);
    expect(after.refunded - before.refunded).toBeCloseTo(100, 2);
    expect(after.refunds - before.refunds).toBe(1);
    expect(after.actions).toBeGreaterThan(before.actions);
    expect(after.lastActionAt).not.toBeNull();
  });

  it('P6-14 lets the owner decide whether reception gives money back', async () => {
    const manager = await clinic.as('MANAGER');
    const paid = (await pay(await visit(100), 100)).body.id;
    expect((await manager.patch('/clinic/settings', { desk_refunds: false })).body.code).toBe('owner_only');
    expect((await owner.patch('/clinic/settings', { desk_refunds: false })).status).toBe(200);
    try {
      expect((await refund(paid)).body.code).toBe('refunds_closed');
      const body = { note: 'Changed their mind', requestKey: randomUUID() };
      expect((await manager.post(`/payments/${paid}/refund`, body)).status).toBe(201);
    } finally {
      expect((await owner.patch('/clinic/settings', { desk_refunds: true })).status).toBe(200);
    }
  });

  it('P6-10 cancels a paid visit only after its refund', async () => {
    const id = await visit(300);
    const payment = (await pay(id, 100)).body.id;
    expect((await make.step(desk, id, 'CANCELLED', 'Left')).body.code).toBe('refund_first');
    await refund(payment);
    expect((await make.step(desk, id, 'CANCELLED', 'Left')).status).toBe(204);
    expect((await pay(id, 100)).body.code).toBe('nothing_to_pay');
  });

  it('P6-10 holds when a payment and a cancel arrive together', async () => {
    for (let round = 0; round < 5; round++) {
      const id = await visit(300);
      const [paid, cancelled] = await Promise.all([pay(id, 300), make.step(desk, id, 'CANCELLED', 'Left')]);
      expect([paid.status === 201, cancelled.status === 204].filter(Boolean)).toHaveLength(1);
    }
  });

  it('P6-01 lets a manager change a fee, but not below what is paid', async () => {
    const id = await visit(300);
    await pay(id, 100);
    const { version } = (await desk.get(`/visits/${id}/payments`)).body;
    const change = (client: Client, fee: number) =>
      client.put(`/visits/${id}/fee`, { fee, reason: 'Sibling discount', version });
    expect((await change(desk, 200)).status).toBe(403);
    expect((await change(owner, 99)).body.code).toBe('less_than_paid');
    expect((await change(owner, 200)).status).toBe(204);
    expect((await change(owner, 150)).status).toBe(409);
    const row = (await desk.get('/money/balances')).body.find((one: { id: number }) => one.id === id);
    expect(row).toMatchObject({ fee: 200, paid: 100, left: 100 });
  });
});
