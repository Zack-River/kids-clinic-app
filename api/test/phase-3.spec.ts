import { hoursAt, slotsOf } from '../src/visits/slots.js';
import { type Client, TestClinic } from './client.js';
import { Make } from './make.js';

describe('phase 3: visits', () => {
  let clinic: TestClinic;
  let make: Make;
  let desk: Client;
  let nurse: Client;
  let doctor: Client;
  let owner: Client;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor, owner] = [
      await clinic.as('RECEPTION'),
      await clinic.as('NURSE'),
      await clinic.as('DOCTOR'),
      await clinic.as('OWNER'),
    ];
    make = new Make(clinic, desk);
  });
  afterAll(() => clinic.close());
  beforeEach(() => make.emptyRoom());

  const book = (patientId: number, startsAt: string, over: object = {}) =>
    desk.post('/visits', { patientId, doctorId: make.doctorId, startsAt, ...over });
  /** Shifts a booked visit into the past or to today, which the API itself never allows. */
  const shift = (id: number, startsAt: Date) =>
    clinic.database.visit.update({ where: { id }, data: { startsAt, endsAt: new Date(startsAt.getTime() + 900_000) } });

  it('P3-01 cuts working hours into slots that fit', () => {
    expect(slotsOf([{ startMinute: 600, endMinute: 650, slotMinutes: 20 }])).toEqual([
      { start: 600, end: 620 },
      { start: 620, end: 640 },
    ]);
    expect(hoursAt([{ startMinute: 600, endMinute: 650, slotMinutes: 20 }], 640)).toBeUndefined();
  });

  it('P3-01 offers times by hours, bookings and time off', async () => {
    const sunday = make.day(0, 2);
    const free = await make.freeTimes(sunday);
    expect(free).toHaveLength(24); // 10:00 to 16:00, every 15 minutes
    expect(await make.freeTimes(make.day(5, 2))).toEqual([]); // Friday

    const { id } = await make.patient();
    expect((await book(id, free[3])).status).toBe(201);
    expect(await make.freeTimes(sunday)).toEqual(free.filter((time) => time !== free[3]));

    const off = await owner.post(`/doctors/${make.doctorId}/absences`, { startsOn: sunday, endsOn: sunday });
    expect(off).toMatchObject({ status: 201, body: { toMove: 1 } });
    expect(await make.freeTimes(sunday)).toEqual([]);
    expect((await book(id, free[5])).body.fields).toEqual({ startsAt: 'doctor_not_working' });
    expect((await owner.send('DELETE', `/absences/${off.body.id}`)).status).toBe(204);
    expect(await make.freeTimes(sunday)).toHaveLength(23);
  });

  it('P3-13 closes the clinic for every doctor in one step', async () => {
    const day = make.day(1, 5);
    const doctors = (await desk.get('/staff/doctors')).body as { id: number }[];
    const { id } = await make.patient();
    expect((await book(id, (await make.freeTimes(day))[0])).status).toBe(201);
    expect((await desk.post('/absences', { startsOn: day, endsOn: day })).status).toBe(403);
    expect((await owner.post('/absences', { startsOn: day, endsOn: '2020-01-01' })).status).toBe(422);
    const closed = await owner.post('/absences', { startsOn: day, endsOn: day, reason: 'Holiday' });
    expect(closed).toMatchObject({ status: 201, body: { doctors: doctors.length, toMove: 1 } });
    for (const doctor of doctors) expect(await make.freeTimes(day, doctor.id)).toEqual([]);
    await clinic.database.doctorAbsence.deleteMany({ where: { startsOn: new Date(day) } });
    expect(await make.freeTimes(day)).toHaveLength(23);
  });

  it('P3-02 accepts exactly one of twelve bookings made at once', async () => {
    const [time] = await make.freeTimes(make.day(1, 2));
    const patients = await Promise.all(Array.from({ length: 12 }, () => make.patient()));
    const answers = await Promise.all(patients.map(({ id }) => book(id, time)));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(answers.filter(({ body }) => body.code === 'time_taken')).toHaveLength(11);
  });

  it('P3-03 never puts a patient in two visits at once', async () => {
    const [time, later] = await make.freeTimes(make.day(2, 2));
    const { id } = await make.patient();
    const answers = await Promise.all([book(id, time), book(id, time, { doctorId: 1 })]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(answers.map(({ body }) => body.code)).toContain('patient_has_visit');
    expect((await book(id, later, { doctorId: 1 })).status).toBe(201);

    const { patientId } = await make.waiting();
    expect((await desk.post('/visits/walk-in', { patientId, doctorId: 1 })).body.code).toBe('already_waiting');
  });

  it('P3-04 refuses the past and hours off, and takes a walk-in', async () => {
    const { id } = await make.patient();
    expect((await book(id, '2020-01-05T09:00:00Z')).body.fields).toEqual({ startsAt: 'in_the_past' });
    expect((await book(id, `${make.day(0)}T02:00:00Z`)).body.fields).toEqual({ startsAt: 'doctor_not_working' });
    expect((await book(id, (await make.freeTimes(make.day(0)))[0], { doctorId: 4 })).body.fields).toEqual({
      doctorId: 'not_a_doctor',
    });
    const walkIn = await desk.post('/visits/walk-in', { patientId: id, doctorId: make.doctorId });
    expect(walkIn.status).toBe(201);
    expect((await desk.get(`/visits/${walkIn.body.id}`)).body).toMatchObject({ status: 'CHECKED_IN', isWalkIn: true });
  });

  it('P3-05 allows only the drawn steps', async () => {
    const { visitId } = await make.waiting();
    expect((await make.step(desk, visitId, 'COMPLETED')).body.code).toBe('wrong_step');
    expect((await make.step(doctor, visitId, 'WITH_DOCTOR')).status).toBe(204);
    expect((await make.step(desk, visitId, 'CANCELLED', 'x')).body.code).toBe('wrong_step');
    expect((await make.step(doctor, visitId, 'CHECKED_IN')).status).toBe(204);
    expect((await make.step(doctor, visitId, 'WITH_DOCTOR')).status).toBe(204);

    const other = await make.waiting();
    expect((await make.step(doctor, other.visitId, 'WITH_DOCTOR')).body.code).toBe('doctor_busy');
    expect((await make.step(doctor, visitId, 'COMPLETED')).status).toBe(204);
    for (const to of ['CHECKED_IN', 'CANCELLED', 'WITH_DOCTOR']) {
      expect((await make.step(desk, visitId, to, 'x')).body.code).toBe('wrong_step');
    }
    expect((await make.step(nurse, other.visitId, 'CANCELLED', 'x')).status).toBe(403);
    expect((await desk.post(`/visits/${other.visitId}/step`, { to: 'WITH_DOCTOR', version: 99 })).body.code).toBe(
      'changed_by_someone_else',
    );
  });

  it('P3-05 checks a patient in only on the day of the visit', async () => {
    const [time] = await make.freeTimes(make.day(3, 2));
    const visitId = (await book((await make.patient()).id, time)).body.id;
    expect((await make.step(desk, visitId, 'CHECKED_IN')).body.code).toBe('not_today');
    await shift(visitId, new Date());
    expect((await make.step(desk, visitId, 'CHECKED_IN')).status).toBe(204);
  });

  it('P3-06 gives ten arrivals at once ten numbers in a row', async () => {
    const patients = await Promise.all(Array.from({ length: 10 }, () => make.patient()));
    const answers = await Promise.all(
      patients.map(({ id }) => desk.post('/visits/walk-in', { patientId: id, doctorId: 1 })),
    );
    const numbers = answers.map(({ body }) => body.queueNumber as number).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 10 }, (_, index) => numbers[0] + index));
  });

  it('P3-07 needs a reason to cancel, and a passed time to mark as missed', async () => {
    const [time] = (await make.freeTimes(make.day(0, 3))).slice(-1);
    const visitId = (await book((await make.patient()).id, time)).body.id;
    expect((await make.step(desk, visitId, 'NO_SHOW')).body.code).toBe('not_started_yet');
    expect((await make.step(desk, visitId, 'CANCELLED')).body.fields).toEqual({ reason: 'needed' });
    expect((await make.step(desk, visitId, 'CANCELLED', 'Parent called')).status).toBe(204);
    expect(await make.freeTimes(make.day(0, 3))).toContain(time);

    const missed = (await book((await make.patient()).id, time)).body.id;
    await shift(missed, new Date(Date.now() - 60_000));
    expect((await make.step(desk, missed, 'NO_SHOW')).status).toBe(204);
    // The family arrives late after all.
    await shift(missed, new Date());
    expect((await make.step(desk, missed, 'CHECKED_IN')).status).toBe(204);
  });

  it('P3-08 records measurements and refuses impossible ones', async () => {
    const { visitId, patientId } = await make.waiting();
    const save = (client: Client, values: object) => client.put(`/visits/${visitId}/measurement`, values);
    expect((await save(nurse, { weightKg: 12.35, heightCm: 86.5, temperatureC: 3.8 })).body.fields).toHaveProperty(
      'temperatureC',
    );
    expect((await save(nurse, {})).body.fields).toEqual({ weightKg: 'nothing_measured' });
    expect((await save(desk, { weightKg: 12 })).status).toBe(403);
    expect((await save(nurse, { weightKg: 12.35, heightCm: 86.5 })).body).toEqual({ version: 0 });
    expect((await save(nurse, { weightKg: 13 })).status).toBe(409);
    expect((await save(doctor, { weightKg: 12.53, heightCm: 86.5, version: 0 })).body).toEqual({ version: 1 });
    expect((await nurse.get(`/patients/${patientId}/measurements`)).body[0]).toMatchObject({ weightKg: '12.53' });
    const log = (await owner.get(`/audit?type=Visit&id=${visitId}`)).body[0];
    expect([log.oldValues.weightKg, log.newValues.weightKg]).toEqual(['12.35', 12.53]);
  });

  it('P3-08 refuses measurements before the patient arrives', async () => {
    const [time] = await make.freeTimes(make.day(1, 3));
    const visitId = (await book((await make.patient()).id, time)).body.id;
    expect((await nurse.put(`/visits/${visitId}/measurement`, { weightKg: 10 })).body.code).toBe('not_arrived');
  });

  it('P3-09 sends the new board to an open screen, without names', async () => {
    await clinic.app.listen(0, '127.0.0.1');
    const stop = new AbortController();
    const reply = await fetch(`${await clinic.app.getUrl()}/api/queue/live`, { signal: stop.signal });
    expect(reply.headers.get('content-type')).toContain('text/event-stream');
    const reader = reply.body!.pipeThrough(new TextDecoderStream()).getReader();
    let seen = '';
    const until = async (done: () => boolean) => {
      while (!done()) seen += (await reader.read()).value ?? '';
    };
    const boards = () =>
      seen
        .split('\n')
        .filter((line) => line.startsWith('data: {"day"'))
        .map((line) => JSON.parse(line.slice(6)));

    await until(() => boards().length > 0);
    const { visitId, patientId } = await make.waiting();
    const { queueNumber, patient } = (await desk.get(`/visits/${visitId}`)).body;
    await until(() =>
      boards()
        .at(-1)
        .waiting.some((row: { number: number }) => row.number === queueNumber),
    );
    await make.step(doctor, visitId, 'WITH_DOCTOR');
    await until(() =>
      boards()
        .at(-1)
        .now.some((row: { number: number }) => row.number === queueNumber),
    );
    stop.abort();
    expect(patientId).toBe(patient.id);
    expect(seen).not.toContain(patient.fullName);
    expect(Object.keys(boards().at(-1).now[0])).toEqual(['number', 'departmentId', 'doctor']);
  });

  it('P3-10 measures the wait from arrival to the call', async () => {
    const { visitId } = await make.waiting();
    await clinic.database.visit.update({
      where: { id: visitId },
      data: { checkedInAt: new Date(Date.now() - 600_000) },
    });
    await make.step(doctor, visitId, 'WITH_DOCTOR');
    const { checkedInAt, calledAt } = (await desk.get(`/visits/${visitId}`)).body;
    expect((Date.parse(calledAt) - Date.parse(checkedInAt)) / 60_000).toBeCloseTo(10, 0);
  });

  it('P3-11 moves a visit under the same rules', async () => {
    const [first, second, third] = await make.freeTimes(make.day(2, 3));
    const visitId = (await book((await make.patient()).id, first)).body.id;
    await book((await make.patient()).id, second);
    const move = (startsAt: string, version: number) => desk.post(`/visits/${visitId}/move`, { startsAt, version });
    expect((await move(second, 0)).body.code).toBe('time_taken');
    expect((await move('2020-01-05T09:00:00Z', 0)).status).toBe(422);
    expect((await move(third, 0)).status).toBe(204);
    expect((await move(first, 0)).body.code).toBe('changed_by_someone_else');
    expect(await make.freeTimes(make.day(2, 3))).toContain(first);
  });

  it('P3-12 refuses working hours that overlap', async () => {
    const save = (client: Client, hours: object[]) => client.put('/doctors/1/hours', { hours });
    const morning = { weekday: 4, startMinute: 600, endMinute: 720, slotMinutes: 20 };
    const before = (await owner.get('/doctors/1/hours')).body.hours.map(
      ({ weekday, startMinute, endMinute, slotMinutes }: typeof morning) => ({
        weekday,
        startMinute,
        endMinute,
        slotMinutes,
      }),
    );
    expect((await save(owner, [morning, { ...morning, startMinute: 700, endMinute: 800 }])).body.fields).toEqual({
      'hours.1.startMinute': 'overlaps',
    });
    expect((await save(owner, [{ ...morning, endMinute: 500 }])).status).toBe(422);
    expect((await save(desk, [morning])).status).toBe(403);
    expect((await save(owner, [morning, { ...morning, startMinute: 720, endMinute: 800 }])).status).toBe(204);
    expect(await make.freeTimes(make.day(4), 1)).toHaveLength(10);
    expect((await save(owner, before)).status).toBe(204);
  });
});
