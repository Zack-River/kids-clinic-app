import { type APIResponse, type FullConfig, request } from '@playwright/test';
import { password, type Role, stateOf } from './clinic.ts';

const must = async (answer: APIResponse): Promise<APIResponse> => {
  if (!answer.ok()) throw new Error(`${answer.url()}: ${answer.status()} ${await answer.text()}`);
  return answer;
};

/** The doctors work every hour of every day here, so the story runs on a Friday night too. */
export default async function setup(config: FullConfig): Promise<void> {
  const visitor = () => request.newContext({ baseURL: config.projects[0].use.baseURL });
  const staff = async (role: Role) => {
    const person = await visitor();
    await must(await person.post('/api/auth/sign-in', { data: { username: role.toLowerCase(), password } }));
    await person.storageState({ path: stateOf(role) });
    return person;
  };
  const [clinic, desk] = await Promise.all(
    (['OWNER', 'RECEPTION', 'MANAGER', 'DOCTOR', 'NURSE'] as const).map((role) => staff(role)),
  );

  // A parent has no password: reception reads a code out, and it works once.
  const family = await (await must(await desk.get('/api/patients/1'))).json();
  const { id, phone } = family.guardians[0];
  const { code } = await (await must(await desk.post(`/api/guardians/${id}/portal-code`))).json();
  const parent = await visitor();
  await must(await parent.post('/api/portal/sign-in', { data: { phone, code } }));
  await parent.storageState({ path: stateOf('PARENT') });

  // The owner makes an entrance screen of another device, which signs them out there.
  const gate = await visitor();
  await must(await gate.post('/api/auth/sign-in', { data: { username: 'owner', password } }));
  await must(await gate.post('/api/gates', { data: { name: 'Main door' } }));
  await gate.storageState({ path: stateOf('GATE') });

  const hours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startMinute: 0,
    endMinute: 1440,
    slotMinutes: 15,
  }));
  for (const doctor of [1, 3]) {
    await must(await clinic.put(`/api/doctors/${doctor}/hours`, { data: { hours } }));
  }
}
