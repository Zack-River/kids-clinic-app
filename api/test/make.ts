import { randomInt } from 'node:crypto';
import { addDays, localDay, weekday } from '../src/common/clock.js';
import { type Module, modules as every } from '../src/settings/shape.js';
import type { Client, TestClinic } from './client.js';

let made = 0;

/** Shortcuts for the steps that most tests start from. All go through the API. */
export class Make {
  readonly doctorId = 3;

  constructor(
    private readonly clinic: TestClinic,
    private readonly desk: Client,
  ) {}

  async patient(over: object = {}): Promise<{ id: number; guardianId: number }> {
    made++;
    const phone = `0112${randomInt(1e10)}`;
    const answer = await this.desk.post('/patients', {
      fullName: `طفل مولد ${made}`,
      birthDate: '2024-01-15',
      sex: 'FEMALE',
      evenIfRegistered: true,
      guardian: { relationship: 'MOTHER', person: { fullName: `أم مولد ${made}`, phone } },
      ...over,
    });
    if (answer.status !== 201) throw new Error(JSON.stringify(answer.body));
    const { guardians } = (await this.desk.get(`/patients/${answer.body.id}`)).body;
    return { id: answer.body.id, guardianId: guardians[0].id };
  }

  /** The next day, from a week ahead, that is a given weekday (Sunday is 0). */
  day(wanted: number, weeks = 1): string {
    let day = addDays(localDay(new Date(), this.clinic.config.timezone), weeks * 7);
    while (weekday(day) !== wanted) day = addDays(day, 1);
    return day;
  }

  async freeTimes(day: string, doctorId = this.doctorId): Promise<string[]> {
    return (await this.desk.get(`/doctors/${doctorId}/free-times?day=${day}`)).body;
  }

  /** A patient already in the waiting room. */
  async waiting(over: object = {}): Promise<{ visitId: number; patientId: number; guardianId: number }> {
    const patient = await this.patient(over);
    const answer = await this.desk.post('/visits/walk-in', { patientId: patient.id, doctorId: this.doctorId });
    if (answer.status !== 201) throw new Error(JSON.stringify(answer.body));
    return { visitId: answer.body.id, patientId: patient.id, guardianId: patient.guardianId };
  }

  /** Turns parts of the app on for a test, without the owner's screen. */
  async open(modules: readonly Module[] = every): Promise<void> {
    const value = modules.join(',');
    await this.clinic.database.setting.upsert({
      where: { key: 'modules' },
      create: { key: 'modules', value },
      update: { value },
    });
  }

  /** A line of one of the lists that the owner keeps. */
  async line(list: string, data: object): Promise<number> {
    const answer = await (await this.clinic.as('OWNER')).post(`/lists/${list}`, data);
    if (answer.status !== 201) throw new Error(JSON.stringify(answer.body));
    return answer.body.id;
  }

  /** A grown-up, who is their own contact. */
  adult(sex: 'MALE' | 'FEMALE' = 'MALE', over: object = {}) {
    const phone = `0112${randomInt(1e10)}`;
    const name = `مريض بالغ ${++made}`;
    return this.patient({
      fullName: name,
      sex,
      birthDate: '1985-03-01',
      guardian: { relationship: 'SELF', person: { fullName: name, phone } },
      ...over,
    });
  }

  async step(client: Client, visitId: number, to: string, reason?: string) {
    const { version } = (await client.get(`/visits/${visitId}`)).body;
    return client.post(`/visits/${visitId}/step`, { to, reason, version });
  }

  /** Clears the doctor's room, since only one patient is seen at a time. */
  async emptyRoom(): Promise<void> {
    await this.clinic.database.visit.updateMany({
      where: { status: 'WITH_DOCTOR' },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
  }
}
