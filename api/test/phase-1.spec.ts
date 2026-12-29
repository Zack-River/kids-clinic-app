import { codeAt, hashPassword, stepAt } from '../src/common/secret.js';
import { changes } from '../src/audit/audit.service.js';
import { type Client, TestClinic } from './client.js';

const base32 = (text: string) => {
  const bits = [...text]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
};

describe('phase 1: sign-in and staff', () => {
  let clinic: TestClinic;
  let owner: Client;
  let manager: Client;
  let made = 0;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    owner = await clinic.as('OWNER');
    manager = await clinic.as('MANAGER');
  });
  afterAll(() => clinic.close());

  /** A new staff member who has already chosen a password. */
  async function member(role = 'RECEPTION') {
    const username = `member${++made}`;
    const added = await owner.post('/staff', {
      role,
      name: 'Test Member',
      username,
      isPractitioner: role === 'DOCTOR',
    });
    expect(added.status).toBe(201);
    const client = clinic.visitor(`10.1.0.${made}`);
    await client.post('/auth/sign-in', { username, password: added.body.password });
    const password = 'a long enough phrase';
    expect((await client.post('/auth/password', { current: added.body.password, next: password })).status).toBe(204);
    return { id: added.body.user.id as number, username, password, client, first: added.body.password as string };
  }
  const signIn = (client: Client, username: string, password: string) =>
    client.post('/auth/sign-in', { username, password });

  it('P1-01 signs in, stays signed in and signs out', async () => {
    const { username, password } = await member();
    const client = clinic.visitor();
    const answer = await signIn(client, username.toUpperCase(), password);
    expect(answer).toMatchObject({ status: 200, body: { twoStep: false } });
    expect(String(answer.headers['set-cookie'])).toMatch(/HttpOnly.*Secure.*SameSite=Strict/);
    expect((await client.get('/auth/me')).body).toMatchObject({ username, role: 'RECEPTION' });

    const old = client.cookie;
    expect((await client.post('/auth/sign-out')).status).toBe(204);
    client.cookie = old;
    expect((await client.get('/auth/me')).status).toBe(401);
  });

  it('P1-02 answers a wrong password and an unknown name alike', async () => {
    const { username } = await member();
    const visitor = clinic.visitor();
    const wrong = await signIn(visitor, username, 'not the password');
    const unknown = await signIn(visitor, 'nobody-here', 'not the password');
    expect(wrong).toMatchObject({ status: 401, body: { code: 'wrong_sign_in' } });
    expect(unknown.body).toEqual(wrong.body);
  });

  it('P1-03 locks a name after five wrong tries, even at once', async () => {
    const { username, password } = await member();
    const answers = await Promise.all(
      Array.from({ length: 8 }, () => signIn(clinic.visitor(), username, 'wrong guess')),
    );
    expect(answers.filter(({ status }) => status === 401)).toHaveLength(5);
    expect(answers.filter(({ status }) => status === 429)).toHaveLength(3);
    expect((await signIn(clinic.visitor(), username, password)).body.code).toBe('locked');
    expect(await clinic.redis.ttl(`tries:${username}`)).toBeGreaterThan(800);
  });

  it('P1-04 asks new staff for their own password first', async () => {
    const added = await owner.post('/staff', { role: 'NURSE', name: 'New Nurse', username: 'new.nurse' });
    const client = clinic.visitor();
    await signIn(client, 'new.nurse', added.body.password);
    expect((await client.get('/auth/me')).body.mustChangePassword).toBe(true);

    const reset = await owner.post(`/staff/${added.body.user.id}/reset`);
    expect((await client.get('/auth/me')).status).toBe(401);
    const manage = clinic.visitor();
    await clinic.database.user.update({ where: { id: added.body.user.id }, data: { role: 'MANAGER' } });
    await signIn(manage, 'new.nurse', reset.body.password);
    expect(await manage.get('/staff')).toMatchObject({ status: 403, body: { code: 'password_change_needed' } });

    const change = (next: string) => manage.post('/auth/password', { current: reset.body.password, next });
    expect((await change('short')).body.fields).toHaveProperty('next');
    expect((await change('my new.nurse word')).body.fields).toEqual({ next: 'has_your_name' });
    expect((await change(reset.body.password)).body.fields).toHaveProperty('next');
    expect((await change('five yellow lemons')).status).toBe(204);
    expect((await manage.get('/staff')).status).toBe(200);
  });

  it('P1-05 ends other sessions when the password changes', async () => {
    const { username, password, client } = await member();
    const phone = clinic.visitor();
    await signIn(phone, username, password);
    expect((await phone.get('/auth/me')).status).toBe(200);
    expect(
      (await client.post('/auth/password', { current: 'wrong one', next: 'another long phrase' })).body.fields,
    ).toEqual({ current: 'wrong' });
    await client.post('/auth/password', { current: password, next: 'another long phrase' });
    expect((await phone.get('/auth/me')).status).toBe(401);
    expect((await client.get('/auth/me')).status).toBe(200);
  });

  it('P1-06 ends access at once when an account closes', async () => {
    const { id, username, password, client } = await member();
    expect((await manager.patch(`/staff/${id}`, { isActive: false })).status).toBe(200);
    expect((await client.get('/auth/me')).status).toBe(401);
    expect((await signIn(clinic.visitor(), username, password)).status).toBe(401);
  });

  it('P1-07 follows the standard for phone codes', () => {
    const secret = Buffer.from('12345678901234567890');
    // From RFC 6238, appendix B.
    const published: [number, string][] = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1234567890, '89005924'],
      [20000000000, '65353130'],
    ];
    for (const [second, code] of published) expect(codeAt(secret, stepAt(second * 1000), 8)).toBe(code);
  });

  it('P1-07 asks for a phone code, and takes each one once', async () => {
    const { id, username, password, client } = await member('DOCTOR');
    const { body } = await client.post('/auth/two-step');
    const secret = base32(body.secret);
    expect(body.picture).toMatch(/^data:image\/png/);
    expect((await client.post('/auth/two-step/confirm', { code: '000000' })).status).toBe(422);
    expect((await client.post('/auth/two-step/confirm', { code: codeAt(secret, stepAt() - 1) })).status).toBe(204);
    const stored = await clinic.database.user.findUniqueOrThrow({ where: { id } });
    expect(stored.twoStepSecret).not.toContain(body.secret);

    const phone = clinic.visitor();
    const first = await signIn(phone, username, password);
    expect(first.body.twoStep).toBe(true);
    expect((await phone.get('/auth/me')).status).toBe(401);
    const code = codeAt(secret, stepAt());
    expect((await phone.post('/auth/second-step', { ticket: first.body.ticket, code })).status).toBe(204);
    expect((await phone.get('/auth/me')).body.hasTwoStep).toBe(true);

    const again = await signIn(clinic.visitor(), username, password);
    const replay = await clinic.visitor().post('/auth/second-step', { ticket: again.body.ticket, code });
    expect(replay).toMatchObject({ status: 401, body: { code: 'wrong_code' } });

    expect((await client.post('/auth/two-step/stop', { password })).status).toBe(204);
    expect((await signIn(clinic.visitor(), username, password)).body.twoStep).toBe(false);
  });

  it('P1-08 keeps a manager away from owners', async () => {
    const create = { role: 'OWNER', name: 'Second Owner', username: 'second.owner' };
    expect(await manager.post('/staff', create)).toMatchObject({ status: 403, body: { code: 'owner_only' } });
    const { id } = await clinic.database.user.findFirstOrThrow({ where: { role: 'OWNER' } });
    expect((await manager.patch(`/staff/${id}`, { name: 'Changed' })).status).toBe(403);
    expect((await manager.post(`/staff/${id}/reset`)).status).toBe(403);
    const nurse = await clinic.database.user.findFirstOrThrow({ where: { role: 'NURSE' } });
    expect((await manager.patch(`/staff/${nurse.id}`, { role: 'OWNER' })).status).toBe(403);
    expect((await manager.patch(`/staff/${nurse.id}`, { isPractitioner: true })).body.fields).toHaveProperty(
      'isPractitioner',
    );
  });

  it('P1-08 lets only the owner and manager manage staff', async () => {
    for (const role of ['DOCTOR', 'NURSE', 'RECEPTION'] as const) {
      expect((await (await clinic.as(role)).get('/staff')).status).toBe(403);
    }
  });

  it('P1-09 keeps the last owner, even when two leave at once', async () => {
    const { user } = (await owner.post('/staff', { role: 'OWNER', name: 'Second Owner', username: 'second.owner' }))
      .body;
    const first = await clinic.database.user.findFirstOrThrow({ where: { role: 'OWNER' } });
    expect((await owner.patch(`/staff/${first.id}`, { isActive: false })).body.code).toBe('not_yourself');

    const second = clinic.visitor();
    const passwordHash = await hashPassword('a long enough phrase');
    await clinic.database.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } });
    await signIn(second, 'second.owner', 'a long enough phrase');
    const answers = await Promise.all([
      owner.patch(`/staff/${user.id}`, { role: 'MANAGER' }),
      second.patch(`/staff/${first.id}`, { role: 'MANAGER' }),
    ]);
    expect(answers.map(({ status }) => status).sort()).not.toEqual([200, 200]);
    expect(await clinic.database.user.count({ where: { role: 'OWNER', isActive: true } })).toBe(1);
    await clinic.database.user.update({ where: { id: first.id }, data: { role: 'OWNER' } });
    await clinic.database.user.update({ where: { id: user.id }, data: { role: 'MANAGER', isActive: false } });
  });

  it('P1-10 logs old and new values', async () => {
    const { id } = await member();
    await owner.patch(`/staff/${id}`, { name: 'Renamed Member' });
    const { body } = await owner.get(`/audit?type=User&id=${id}`);
    expect(body[0]).toMatchObject({
      action: 'changed',
      oldValues: { name: 'Test Member' },
      newValues: { name: 'Renamed Member' },
    });
    expect(body.map((row: { action: string }) => row.action)).toContain('password_changed');
    expect(JSON.stringify(body)).not.toMatch(/scrypt/);
  });

  it('P1-10 blanks secrets and skips values that did not change', () => {
    expect(changes({ passwordHash: 'a', name: 'x' }, { passwordHash: 'b', name: 'x', version: 3 })).toEqual({
      old: { passwordHash: '[hidden]' },
      new: { passwordHash: '[hidden]' },
    });
  });

  it('P1-11 opens no staff endpoint without a session', async () => {
    const { paths } = (await clinic.visitor().get('/docs.json')).body;
    const closed = Object.entries<Record<string, { description: string }>>(paths).flatMap(([path, methods]) =>
      Object.entries(methods)
        .filter(([, operation]) => !operation.description.startsWith('Open'))
        .map(([method, { description }]) => {
          // An entrance screen has no session to renew, so it hears that it is closed.
          const refusal = description === 'Needs an open entrance screen.' ? 403 : 401;
          return [method.toUpperCase(), path.replace('/api', '').replace(/\{\w+\}/g, '1'), refusal] as const;
        }),
    );
    expect(closed.length).toBeGreaterThan(8);
    for (const [method, path, refusal] of closed) {
      const answer = await clinic.visitor().send(method as 'GET', path, method === 'GET' ? undefined : {});
      expect(`${method} ${path} ${answer.status}`).toBe(`${method} ${path} ${refusal}`);
    }
  });

  it('P1-12 refuses a write sent from another website', async () => {
    const from = (site: string) =>
      owner.send('PATCH', '/clinic/settings', { clinic_phone: '1' }, { 'sec-fetch-site': site });
    expect(await from('cross-site')).toMatchObject({ status: 403, body: { code: 'other_website' } });
    expect((await from('same-site')).status).toBe(403);
    expect((await from('same-origin')).status).toBe(200);
  });

  it('P1-13 ends a session after 30 idle minutes, and 12 hours at most', async () => {
    const client = await clinic.as('NURSE');
    const [key] = (await clinic.redis.keys('session:*')).slice(-1);
    expect(await clinic.redis.ttl(key)).toBeLessThanOrEqual(1800);
    const { digest } = await import('../src/common/secret.js');
    const own = `session:${digest(client.cookie!)}`;
    await clinic.redis.expire(own, 5);
    await client.get('/auth/me');
    expect(await clinic.redis.ttl(own)).toBeGreaterThan(1700);

    const session = JSON.parse((await clinic.redis.get(own))!);
    await clinic.redis.set(own, JSON.stringify({ ...session, opened: Date.now() - 13 * 3_600_000 }));
    expect((await client.get('/auth/me')).status).toBe(401);
  });

  it('P1-14 saves the clinic settings, one at a time', async () => {
    const before = (await owner.get('/clinic/settings')).body;
    expect((await manager.patch('/clinic/settings', { clinic_address: '1 Test Street' })).body).toMatchObject({
      clinic_address: '1 Test Street',
      clinic_name: before.clinic_name,
      visit_fee: before.visit_fee,
    });
    expect((await clinic.visitor().get('/clinic')).body).toMatchObject({ address: '1 Test Street' });
    expect((await (await clinic.as('RECEPTION')).patch('/clinic/settings', { clinic_name: 'Mine' })).status).toBe(403);
    expect((await owner.patch('/clinic/settings', { visit_fee: -5 })).body.fields).toHaveProperty('visit_fee');
  });

  it('P1-16 signs a person out on every device, and lets them in again', async () => {
    const { id, username, password, client } = await member();
    const second = clinic.visitor('10.1.9.1');
    expect((await second.post('/auth/sign-in', { username, password })).status).toBe(200);
    expect((await owner.post(`/staff/${id}/sign-out`)).status).toBe(204);
    for (const device of [client, second]) expect((await device.get('/auth/me')).status).toBe(401);
    expect((await second.post('/auth/sign-in', { username, password })).status).toBe(200);
    expect((await second.get('/auth/me')).status).toBe(200);
    expect((await second.post(`/staff/${id}/sign-out`)).status).toBe(403);
    const { body: me } = await owner.get('/auth/me');
    expect((await owner.post(`/staff/${me.id}/sign-out`)).body.code).toBe('not_yourself');
    expect((await manager.post(`/staff/${me.id}/sign-out`)).body.code).toBe('owner_only');
    expect((await owner.get('/auth/me')).status).toBe(200);
  });

  it('P1-15 has no way in without a password, and turns off nothing', async () => {
    const visitor = clinic.visitor();
    for (const path of ['/auth/demo', '/portal/demo']) {
      expect((await visitor.post(path, { role: 'OWNER' })).status).toBe(404);
    }
    expect(visitor.cookie).toBeUndefined();
    const added = await owner.post('/staff', { role: 'NURSE', name: 'New nurse', username: 'late.nurse' });
    expect(added.status).toBe(201);
    expect((await owner.post(`/staff/${added.body.user.id}/reset`)).body.password).toBeTruthy();
    expect((await owner.patch(`/staff/${added.body.user.id}`, { isActive: false })).status).toBe(200);
  });
});
