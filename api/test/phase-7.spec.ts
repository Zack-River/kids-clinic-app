import { randomUUID } from 'node:crypto';
import type { Queue } from 'bullmq';
import { addDays, localDay, momentAt } from '../src/common/clock.js';
import { fillClinic } from '../src/dummy/clinic.js';
import { emptyDatabase } from '../src/dummy/empty.js';
import { loadDummyData, renewDummyData } from '../src/dummy/load.js';
import { JobsService } from '../src/jobs/jobs.service.js';
import { MessagesService } from '../src/messages/messages.service.js';
import { RemindersService } from '../src/messages/reminders.service.js';
import { type Outgoing, Sender } from '../src/messages/sender.js';
import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

describe('phase 7: reminders and the parent portal', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let nurse: Client;
  let doctor: Client;
  let reminders: RemindersService;
  let messages: MessagesService;
  let sender: Sender;
  let queue: Queue | undefined;
  const sent: Outgoing[] = [];
  let address = 0;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor] = [await clinic.as('RECEPTION'), await clinic.as('NURSE'), await clinic.as('DOCTOR')];
    make = new Make(clinic, desk);
    reminders = clinic.app.get(RemindersService);
    messages = clinic.app.get(MessagesService);
    sender = clinic.app.get(Sender);
    sender.send = async (message) => {
      sent.push(message);
      return randomUUID();
    };
  });
  afterAll(async () => {
    await queue?.obliterate({ force: true });
    await clinic.close();
  });
  beforeEach(() => {
    sent.length = 0;
  });

  const today = () => localDay(new Date(), clinic.config.timezone);
  const until = async (done: () => unknown) => {
    for (let wait = 0; wait < 500; wait++) {
      if (await done()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('It never happened');
  };
  const allow = (patient: { id: number; guardianId: number }) =>
    desk.post(`/patients/${patient.id}/consents`, { guardianId: patient.guardianId, purpose: 'REMINDERS' });
  const phoneOf = async (guardianId: number) =>
    (await clinic.database.guardian.findUniqueOrThrow({ where: { id: guardianId } })).phone!;
  /** A confirmed visit at noon tomorrow, whatever day the doctor works. */
  async function tomorrow(consent = true) {
    const patient = await make.patient();
    if (consent) expect((await allow(patient)).status).toBe(201);
    const startsAt = momentAt(addDays(today(), 1), 720, clinic.config.timezone);
    const visit = await clinic.database.visit.create({
      data: {
        patientId: patient.id,
        doctorId: 1,
        createdById: 5,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 900_000),
      },
    });
    return { ...patient, visitId: visit.id };
  }
  const about = (visitId: number) => clinic.database.message.findMany({ where: { visitId } });
  /** Makes a message ready to go now. */
  const ripen = (visitId: number) =>
    clinic.database.message.updateMany({ where: { visitId }, data: { sendAt: new Date(Date.now() - 1000) } });
  async function parent(guardianId: number): Promise<Client> {
    const { code } = (await desk.post(`/guardians/${guardianId}/portal-code`)).body;
    const client = clinic.visitor(`10.7.0.${++address}`);
    expect((await client.post('/portal/sign-in', { phone: await phoneOf(guardianId), code })).status).toBe(204);
    return client;
  }

  it('P7-01 prepares a visit reminder only with consent', async () => {
    const [yes, no] = [await tomorrow(), await tomorrow(false)];
    await reminders.prepare();
    const [message] = await about(yes.visitId);
    expect(message).toMatchObject({ status: 'WAITING', guardianId: yes.guardianId, template: 'visit_tomorrow' });
    // Four in the afternoon today, or at once when that has passed.
    const four = momentAt(today(), 960, clinic.config.timezone).getTime();
    expect(Math.abs(message.sendAt.getTime() - Math.max(four, Date.now()))).toBeLessThan(5000);
    expect(await about(no.visitId)).toEqual([]);
  });

  it('P7-02 prepares a vaccine reminder three days before', async () => {
    const { id: vaccineId } = (await doctor.post('/vaccines', { name: 'Reminder vaccine' })).body;
    const doses = [{ dueAgeDays: 100, minAgeDays: 100 }];
    await doctor.put(`/vaccines/${vaccineId}/schedule`, { validFrom: '2025-01-01', source: 'Test', doses });
    await doctor.post(`/vaccines/${vaccineId}/schedule/approve`, { validFrom: '2025-01-01' });
    const born = async (daysAgo: number) => {
      const patient = await make.patient({ birthDate: addDays(today(), -daysAgo) });
      await allow(patient);
      return patient.id;
    };
    const [early, soon, late] = [await born(96), await born(97), await born(101)];
    await reminders.prepare();
    const schedule = { schedule: { vaccineId } };
    const found = await clinic.database.message.findMany({
      where: { patientId: { in: [early, soon, late] }, ...schedule },
    });
    expect(found.map(({ patientId, template }) => [patientId, template])).toEqual([[soon, 'vaccine_due']]);
    expect(found[0].dedupeKey).toContain(addDays(today(), 3));

    // Given meanwhile, so nothing goes out.
    await nurse.post(`/patients/${soon}/vaccines/elsewhere`, { vaccineId, doseNumber: 1, givenOn: today() });
    await messages.send(found[0].id, true);
    expect(sent).toEqual([]);
    expect((await clinic.database.message.findUniqueOrThrow({ where: { id: found[0].id } })).status).toBe('CANCELLED');
  });

  it('P7-03 prepares each reminder once, however often it runs', async () => {
    const { visitId } = await tomorrow();
    await Promise.all(Array.from({ length: 5 }, () => reminders.prepare()));
    expect(await about(visitId)).toHaveLength(1);
    expect(await reminders.prepare()).toBe(0);
  });

  it('P7-04 stops the message when consent or the visit ends', async () => {
    const [first, second, third] = [await tomorrow(), await tomorrow(), await tomorrow()];
    await reminders.prepare();
    const status = async (visitId: number) => (await about(visitId))[0].status;
    const consents = (await desk.get(`/patients/${first.id}/consents`)).body;
    await desk.post(
      `/consents/${consents.find(({ purpose }: { purpose: string }) => purpose === 'REMINDERS').id}/withdraw`,
    );
    await make.step(desk, second.visitId, 'CANCELLED', 'Called');
    expect([await status(first.visitId), await status(second.visitId)]).toEqual(['CANCELLED', 'CANCELLED']);
    // Changed by a road that did not cancel the message: the last look catches it.
    await clinic.database.patient.update({ where: { id: third.id }, data: { archivedAt: new Date() } });
    await messages.send((await about(third.visitId))[0].id, false);
    expect([sent, await status(third.visitId)]).toEqual([[], 'CANCELLED']);
  });

  it('P7-05 writes no name and nothing medical', async () => {
    const { visitId, id, guardianId } = await tomorrow();
    await reminders.prepare();
    await messages.send((await about(visitId))[0].id, false);
    const patient = await clinic.database.patient.findUniqueOrThrow({ where: { id } });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(await phoneOf(guardianId));
    expect(sent[0].text).toMatch(/١٢:٠٠/);
    const secrets = [patient.fullName, 'طفل مولد', 'تطعيم', 'لقاح', 'MMR', 'طبيب', 'د.'];
    for (const word of secrets) expect(sent[0].text).not.toContain(word);
    const listed = (await desk.get('/messages?status=SENT')).body.messages[0];
    expect(listed).toMatchObject({ text: sent[0].text, patient: patient.fullName, status: 'SENT' });
    expect((await nurse.get('/messages')).status).toBe(403);
  });

  it('P7-06 tries a failing message three times through the queue, then marks it failed', async () => {
    const [bad, good] = [await tomorrow(), await tomorrow()];
    await reminders.prepare();
    await ripen(bad.visitId);
    await ripen(good.visitId);
    const badPhone = await phoneOf(bad.guardianId);
    const real = sender.send;
    let failures = 0;
    sender.send = async (message) => {
      if (message.to !== badPhone) return real(message);
      failures++;
      throw new Error('The company did not answer');
    };
    queue = await clinic.app.get(JobsService).start(`test-${randomUUID()}`, 10);
    await queue.add('dispatch', {});
    await until(
      async () => (await about(bad.visitId))[0].status === 'FAILED' && (await about(good.visitId))[0].status === 'SENT',
    );
    sender.send = real;
    expect(failures).toBe(3);
    const [failed] = await about(bad.visitId);
    expect(failed.error).toBe('The company did not answer');
    expect((await desk.post(`/messages/${failed.id}/done`)).status).toBe(204);
    expect((await desk.post(`/messages/${failed.id}/done`)).body.code).toBe('already_closed');
  });

  it('P7-07 signs a parent in with a code that works once', async () => {
    const { guardianId } = await make.patient();
    const phone = await phoneOf(guardianId);
    const visitor = clinic.visitor('10.7.1.1');
    // Typed the local way, 011… instead of +2011…
    expect((await visitor.post('/portal/code', { phone: phone.replace('+2', '') })).status).toBe(204);
    await until(() => sent.length);
    expect(sent[0].to).toBe(phone);
    const code = /\d{6}/.exec(sent[0].text)![0];
    const answers = await Promise.all(
      [1, 2, 3].map(() => clinic.visitor('10.7.1.2').post('/portal/sign-in', { phone, code })),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 401, 401]);
    expect(await clinic.redis.keys(`*${phone}*`)).toEqual([]);
  });

  it('P7-07 expires a code and locks after five wrong tries', async () => {
    const { guardianId } = await make.patient();
    const phone = await phoneOf(guardianId);
    const enter = (code: string) => clinic.visitor('10.7.1.3').post('/portal/sign-in', { phone, code });
    const make1 = async () => (await desk.post(`/guardians/${guardianId}/portal-code`)).body.code as string;
    const code = await make1();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let tries = 0; tries < 5; tries++) expect((await enter(wrong)).body.code).toBe('wrong_code');
    expect((await enter(code)).body.code).toBe('wrong_code');

    const second = await make1();
    const keys = (await clinic.redis.keys('portal-code:*')).filter((key) => !key.endsWith('tries'));
    const times = await Promise.all(keys.map((key) => clinic.redis.ttl(key)));
    expect(Math.max(...times)).toBeLessThanOrEqual(600);
    expect(Math.min(...times)).toBeGreaterThan(0);
    await clinic.redis.del(...keys); // Ten minutes later.
    expect((await enter(second)).status).toBe(401);
  });

  it('P7-08 shows a parent only their own patients', async () => {
    const [mine, other] = [await make.patient(), await make.patient()];
    const me = await parent(mine.guardianId);
    expect((await me.get('/portal/me')).body.patients.map(({ id }: { id: number }) => id)).toEqual([mine.id]);
    expect((await me.get(`/portal/patients/${mine.id}`)).body).toMatchObject({ id: mine.id, visits: [] });
    expect((await me.get(`/portal/patients/${other.id}`)).status).toBe(404);
    expect((await me.post(`/portal/patients/${other.id}/reminders`)).status).toBe(404);
    const visit = (
      await desk.post('/visits', { patientId: other.id, doctorId: 3, startsAt: (await make.freeTimes(make.day(0)))[0] })
    ).body.id;
    expect((await me.post(`/portal/visits/${visit}/cancel`)).status).toBe(404);
    // Changing the phone ends the session that the old phone opened.
    await clinic.database.guardian.update({
      where: { id: mine.guardianId },
      data: { phone: `+20119${Date.now() % 10_000_000}` },
    });
    expect((await me.get('/portal/me')).status).toBe(401);
  });

  it('P7-08 leaves notes and diagnoses out of the portal', async () => {
    await make.emptyRoom();
    const { visitId, patientId, guardianId } = await make.waiting();
    await make.step(doctor, visitId, 'WITH_DOCTOR');
    await doctor.put(`/visits/${visitId}/consultation`, {
      symptoms: 'Private words',
      diagnoses: [{ label: 'Private label' }],
    });
    const page = JSON.stringify((await (await parent(guardianId)).get(`/portal/patients/${patientId}`)).body);
    expect(page).toContain('WITH_DOCTOR');
    expect(page).not.toMatch(/Private|fee|note/);
  });

  it('P7-14 asks for no visit from home while the clinic has booking closed', async () => {
    const owner = await clinic.as('OWNER');
    const patient = await make.patient();
    const me = await parent(patient.guardianId);
    const free = `/portal/doctors/3/free-times?day=${make.day(1)}`;
    const [startsAt] = (await me.get(free)).body;
    const say = (body: object) => owner.patch('/clinic/settings', body);
    expect((await say({ online_booking: false, notice: 'Closed for the feast' })).status).toBe(200);
    expect((await clinic.visitor().get('/clinic')).body).toMatchObject({
      bookingOpen: false,
      notice: 'Closed for the feast',
    });
    expect((await me.get(free)).body).toEqual([]);
    const ask = () => me.post('/portal/visits', { patientId: patient.id, doctorId: 3, startsAt });
    expect((await ask()).body.code).toBe('booking_closed');
    await say({ online_booking: true, notice: '' });
    expect((await ask()).status).toBe(201);
  });

  it('P7-09 asks for a free time, and reception answers', async () => {
    const patient = await make.patient();
    await allow(patient);
    const me = await parent(patient.guardianId);
    const [doctorId, day] = [3, make.day(1)];
    const times = (await me.get(`/portal/doctors/${doctorId}/free-times?day=${day}`)).body;
    expect((await me.get('/portal/doctors')).body.map(({ id }: { id: number }) => id)).toContain(doctorId);
    const ask = (startsAt: string) =>
      me.post('/portal/visits', { patientId: patient.id, doctorId, startsAt, note: 'Cough' });
    const first = (await ask(times[0])).body.id;
    expect((await me.get(`/portal/doctors/${doctorId}/free-times?day=${day}`)).body).not.toContain(times[0]);
    const asked = (await desk.get('/visits/requests')).body.find(({ id }: { id: number }) => id === first);
    expect(asked).toMatchObject({ note: 'Cough', status: 'REQUESTED' });
    expect((await make.step(desk, first, 'SCHEDULED')).status).toBe(204);

    const second = (await ask(times[1])).body.id;
    await make.step(desk, second, 'CANCELLED', 'The doctor is away');
    const { visits } = (await me.get(`/portal/patients/${patient.id}`)).body;
    expect(Object.fromEntries(visits.map(({ id, status }: { id: number; status: string }) => [id, status]))).toEqual({
      [first]: 'SCHEDULED',
      [second]: 'CANCELLED',
    });
    expect((await me.post(`/portal/visits/${first}/cancel`)).status).toBe(204);
    expect((await me.post(`/portal/visits/${first}/cancel`)).body.code).toBe('wrong_step');

    for (const time of [times[2], times[3], times[4]]) expect((await ask(time)).status).toBe(201);
    expect((await ask(times[5])).body.code).toBe('too_many_open');
    const far = make.day(1, 8);
    expect((await me.get(`/portal/doctors/${doctorId}/free-times?day=${far}`)).body).toEqual([]);
    expect((await ask((await make.freeTimes(far))[0])).body.fields).toEqual({ startsAt: 'too_far' });
  });

  it('P7-10 gives and withdraws reminder consent', async () => {
    const patient = await make.patient();
    const me = await parent(patient.guardianId);
    const state = async () => (await me.get(`/portal/patients/${patient.id}`)).body.reminders;
    expect((await state()).consent).toBeNull();
    const { canConsent } = await state();
    if (!canConsent)
      await clinic.database.patientGuardian.updateMany({
        where: { patientId: patient.id },
        data: { canConsent: true },
      });
    expect((await me.post(`/portal/patients/${patient.id}/reminders`)).status).toBe(201);
    expect((await state()).consent).toBeTruthy();
    expect(await clinic.database.consent.findFirst({ where: { patientId: patient.id } })).toMatchObject({
      recordedById: null,
    });
    expect((await me.post(`/portal/patients/${patient.id}/reminders/stop`)).status).toBe(204);
    expect((await state()).consent).toBeNull();
  });

  it('P7-11 answers an unknown phone like a known one', async () => {
    const { guardianId } = await make.patient();
    const visitor = clinic.visitor('10.7.2.1');
    const known = await visitor.post('/portal/code', { phone: await phoneOf(guardianId) });
    const unknown = await visitor.post('/portal/code', { phone: '01099999999' });
    expect([unknown.status, unknown.raw]).toEqual([known.status, known.raw]);
    const wrong = async (phone: string) => (await visitor.post('/portal/sign-in', { phone, code: '123456' })).raw;
    expect(await wrong('01099999999')).toBe(await wrong(await phoneOf(guardianId)));
    for (let ask = 0; ask < 2; ask++) await visitor.post('/portal/code', { phone: '01099999999' });
    expect((await visitor.post('/portal/code', { phone: '01099999999' })).status).toBe(429);
    expect((await visitor.post('/portal/code', { phone: 'abc' })).body.fields).toEqual({ phone: 'not_a_phone' });
  });

  it('P7-13 keeps parents out of every staff endpoint, and staff out of the portal', async () => {
    const { guardianId } = await make.patient();
    const me = await parent(guardianId);
    const { paths } = (await me.get('/docs.json')).body as {
      paths: Record<string, Record<string, { description?: string }>>;
    };
    let staffOnly = 0;
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, { description }] of Object.entries(methods)) {
        const url = path.replace('/api', '').replace(/\{\w+\}/g, '1');
        const verb = method.toUpperCase() as 'GET';
        if (/permission|staff/.test(description ?? '')) {
          staffOnly++;
          expect([verb, url, (await me.send(verb, url, verb === 'GET' ? undefined : {})).status]).toEqual([
            verb,
            url,
            403,
          ]);
        }
        if (/parent session/.test(description ?? '')) {
          expect([verb, url, (await desk.send(verb, url, verb === 'GET' ? undefined : {})).status]).toEqual([
            verb,
            url,
            403,
          ]);
        }
      }
    }
    expect(staffOnly).toBeGreaterThan(80);
  });

  it('P7-13 breaks nowhere, whoever calls and whatever is missing', async () => {
    const mother = await clinic.asParent('10.7.3.1');
    const { paths } = (await mother.get('/docs.json')).body as { paths: Record<string, Record<string, unknown>> };
    const callers = [await clinic.as('OWNER'), await clinic.as('DOCTOR'), mother];
    for (const [path, methods] of Object.entries(paths)) {
      // The live board never ends by itself, and signing out would end the session.
      if (/live|sign-out/.test(path)) continue;
      for (const method of Object.keys(methods)) {
        const verb = method.toUpperCase() as 'GET';
        for (const id of [1, 999_999]) {
          const url = path.replace('/api', '').replace(/\{\w+\}/g, String(id));
          for (const caller of callers) {
            const { status } = await caller.send(verb, `${url}?day=${today()}`, verb === 'GET' ? undefined : {});
            expect([verb, url, status < 500]).toEqual([verb, url, true]);
          }
        }
      }
    }
  });

  // Other files expect the short version of the invented clinic.
  afterAll(async () => {
    await emptyDatabase(clinic.database);
    await fillClinic(clinic.database);
  });

  it('P7-12 loads the dummy data into an empty clinic, and replaces a full one only when told to', async () => {
    const options = { password: 'a password for tests', timezone: clinic.config.timezone };
    await make.patient();
    const before = await clinic.database.patient.count();
    await expect(loadDummyData(clinic.database, options)).rejects.toThrow('already holds data');
    expect(await clinic.database.patient.count()).toBe(before);

    await loadDummyData(clinic.database, { ...options, replace: true });
    const patients = await clinic.database.patient.count();
    expect(patients).toBeGreaterThan(6);
    expect(await clinic.database.growthReference.count()).toBe(1048);

    await emptyDatabase(clinic.database);
    await loadDummyData(clinic.database, options);
    expect(await clinic.database.patient.count()).toBe(patients);

    for (const username of ['owner', 'manager', 'doctor', 'nurse', 'reception']) {
      const visitor = clinic.visitor('10.7.4.1');
      expect((await visitor.post('/auth/sign-in', { username, password: options.password })).status).toBe(200);
      expect((await visitor.get('/auth/me')).body).toMatchObject({ username, mustChangePassword: false });
    }
    expect((await (await clinic.asParent()).get('/portal/me')).body.patients.length).toBeGreaterThan(0);
  }, 60_000);

  it('P7-15 renews an old invented hospital for today, and refuses anyone who may be real', async () => {
    const db = clinic.database;
    const options = { password: 'a password for tests', timezone: clinic.config.timezone };
    const visitsToday = () => db.visit.count({ where: { queueDate: new Date(today()) } });
    const arrivals = () => db.emergencyCase.count({ where: { arrivedAt: { gt: new Date(Date.now() - 86_400_000) } } });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 3 * 86_400_000 });
    try {
      await loadDummyData(db, { ...options, replace: true, hospital: true });
    } finally {
      vi.useRealTimers();
    }
    expect([await visitsToday(), await arrivals()]).toEqual([0, 0]);

    const guardian = await db.guardian.findFirstOrThrow();
    await db.guardian.update({ where: { id: guardian.id }, data: { phone: '+201000000000' } });
    await expect(renewDummyData(db, options)).rejects.toThrow('may hold real people');
    expect(await db.guardian.count({ where: { phone: '+201000000000' } })).toBe(1);
    await db.guardian.update({ where: { id: guardian.id }, data: { phone: guardian.phone } });

    const [patients, beds] = [await db.patient.count(), await db.bed.count()];
    await renewDummyData(db, options);
    expect([await db.patient.count(), await db.bed.count()]).toEqual([patients, beds]);
    expect(await visitsToday()).toBeGreaterThan(0);
    expect(await arrivals()).toBeGreaterThan(0);

    await db.setting.update({ where: { key: 'print_footer' }, data: { value: 'عيادة حقيقية' } });
    await expect(renewDummyData(db, options)).rejects.toThrow('may hold real people');
    expect(await db.patient.count()).toBe(patients);
    await emptyDatabase(db);
    await expect(renewDummyData(db, options)).rejects.toThrow('is empty');

    // A start that repeats fills an empty clinic once, begins again after a cut, and never replaces people.
    const again = { ...options, first: true };
    const mark = { key: 'dummy_data_unfinished', value: 'yes' };
    await emptyDatabase(db);
    expect(await loadDummyData(db, again)).toBe(true);
    const people = await db.patient.count();
    expect([people > 0, await db.setting.count({ where: { key: mark.key } })]).toEqual([true, 0]);

    const { id } = await db.patient.findFirstOrThrow();
    await db.patient.update({ where: { id }, data: { fullName: 'اسم كتبه شخص' } });
    expect(await loadDummyData(db, again)).toBe(false);
    expect((await db.patient.findUniqueOrThrow({ where: { id } })).fullName).toBe('اسم كتبه شخص');

    await db.setting.create({ data: mark });
    expect(await loadDummyData(db, again)).toBe(true);
    expect((await db.patient.findUniqueOrThrow({ where: { id } })).fullName).not.toBe('اسم كتبه شخص');
    expect(await db.patient.count()).toBe(people);
  }, 120_000);
});
