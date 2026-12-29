import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Alerts } from '../src/common/alerts.js';
import { fillClinic } from '../src/dummy/clinic.js';
import { emptyDatabase } from '../src/dummy/empty.js';
import { createFirstOwner } from '../src/first-owner.js';
import { BackupsService } from '../src/system/backups.service.js';
import { TestClinic } from './client.js';

describe('phase 9: production', () => {
  let clinic: TestClinic;
  beforeAll(async () => {
    clinic = await TestClinic.open();
  });
  afterAll(async () => {
    await emptyDatabase(clinic.database);
    await fillClinic(clinic.database);
    await clinic.close();
  });

  const folder = () => clinic.config.backupsPath!;
  const nameFor = (hoursAgo: number) =>
    `${new Date(Date.now() - hoursAgo * 3_600_000).toISOString().slice(0, 19).replaceAll(':', '')}Z`;
  const put = (name: string) => mkdir(join(folder(), name), { recursive: true });
  beforeEach(() => rm(folder(), { recursive: true, force: true }));

  it('P9-03 tells the owner whether backups still arrive', async () => {
    const owner = await clinic.as('OWNER');
    const state = async () => (await owner.get('/reports/system')).body.backup.state;
    expect(await state()).toBe('late');
    await put('.unfinished');
    expect(await state()).toBe('late');
    await put(nameFor(27));
    expect(await state()).toBe('late');
    await put(nameFor(3));
    expect(await state()).toBe('ok');
    expect((await (await clinic.as('RECEPTION')).get('/reports/system')).status).toBe(403);
  });

  it('P9-03 sends an alert when backups stop, and none while they work', async () => {
    const send = vi.spyOn(clinic.app.get(Alerts), 'send').mockImplementation(() => {});
    const backups = clinic.app.get(BackupsService);
    await put(nameFor(3));
    await backups.watch();
    expect(send).not.toHaveBeenCalled();
    await rm(folder(), { recursive: true });
    await backups.watch();
    expect(send).toHaveBeenCalledWith('No backup since the start');
    send.mockRestore();
  });

  it('P9-06 the first owner is made once, and only in an empty clinic', async () => {
    const input = { username: 'first', name: 'أول مالك' };
    await expect(createFirstOwner(clinic.database, input)).rejects.toThrow('already has staff');
    await emptyDatabase(clinic.database);
    await expect(createFirstOwner(clinic.database, { username: 'x', name: '' })).rejects.toThrow();
    const password = await createFirstOwner(clinic.database, input);
    const browser = clinic.visitor();
    expect((await browser.post('/auth/sign-in', { username: 'first', password })).status).toBe(200);
    expect((await browser.get('/auth/me')).body).toMatchObject({ role: 'OWNER', mustChangePassword: true });
    await expect(createFirstOwner(clinic.database, { ...input, username: 'second' })).rejects.toThrow(
      'already has staff',
    );
  });
});
