import { type FullConfig, request } from '@playwright/test';

/** The doctors work every hour of every day here, so the story runs on a Friday night too. */
export default async function setup(config: FullConfig): Promise<void> {
  const clinic = await request.newContext({ baseURL: config.projects[0].use.baseURL });
  await clinic.post('/api/auth/demo', { data: { role: 'OWNER' } });
  const hours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startMinute: 0,
    endMinute: 1440,
    slotMinutes: 15,
  }));
  for (const doctor of [1, 3]) {
    const answer = await clinic.put(`/api/doctors/${doctor}/hours`, { data: { hours } });
    if (!answer.ok()) throw new Error(`The hours were refused: ${await answer.text()}`);
  }
  await clinic.dispose();
}
