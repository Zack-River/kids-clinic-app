import { addDays, localDay, weekday } from '../src/common/clock.js';
import type { Client, TestClinic } from './client.js';

let made = 0;

/** Shortcuts for the steps that most tests start from. All go through the API. */
export class Make {
  readonly doctorId = 3;

  constructor(
    private readonly clinic: TestClinic,
    private readonly desk: Client,
  ) {}

  async child(over: object = {}): Promise<{ id: number; guardianId: number }> {
    made++;
    const phone = `0112${String(Date.now()).slice(-3)}${String(made).padStart(4, '0')}`;
    const answer = await this.desk.post('/children', {
      fullName: `طفل مولد ${made}`,
      birthDate: '2024-01-15',
      sex: 'FEMALE',
      evenIfRegistered: true,
      guardian: { relationship: 'MOTHER', person: { fullName: `أم مولد ${made}`, phone } },
      ...over,
    });
    if (answer.status !== 201) throw new Error(JSON.stringify(answer.body));
    const { guardians } = (await this.desk.get(`/children/${answer.body.id}`)).body;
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

  /** A child already in the waiting room. */
  async waiting(over: object = {}): Promise<{ visitId: number; childId: number; guardianId: number }> {
    const child = await this.child(over);
    const answer = await this.desk.post('/visits/walk-in', { childId: child.id, doctorId: this.doctorId });
    if (answer.status !== 201) throw new Error(JSON.stringify(answer.body));
    return { visitId: answer.body.id, childId: child.id, guardianId: child.guardianId };
  }

  async step(client: Client, visitId: number, to: string, reason?: string) {
    const { version } = (await client.get(`/visits/${visitId}`)).body;
    return client.post(`/visits/${visitId}/step`, { to, reason, version });
  }

  /** Clears the doctor's room, since only one child is seen at a time. */
  async emptyRoom(): Promise<void> {
    await this.clinic.database.visit.updateMany({
      where: { status: 'WITH_DOCTOR' },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
  }
}
