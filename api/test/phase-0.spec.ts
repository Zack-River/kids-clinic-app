import { Controller, Get, Module } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { Public } from '../src/auth/access.js';
import { addDays, dayBounds, localDay, localMinute, momentAt, weekday } from '../src/common/clock.js';
import { frequent } from './queries.js';
import { TestClinic } from './client.js';

describe('phase 0: foundation', () => {
  let clinic: TestClinic;
  beforeAll(async () => {
    clinic = await TestClinic.open();
  });
  afterAll(() => clinic.close());

  it('P0-01 runs on Fastify', () => {
    expect(clinic.app.getHttpAdapter().getType()).toBe('fastify');
  });

  it('P0-02 reports the database and Redis', async () => {
    expect(await clinic.visitor().get('/health')).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  it('P0-02 fails when one of them is away', async () => {
    vi.spyOn(clinic.redis, 'ping').mockRejectedValueOnce(new Error('away'));
    const answer = await clinic.visitor().get('/health');
    expect(answer.status).toBe(503);
    expect(answer.body.details).toEqual({ database: 'up', redis: 'down' });
  });

  it('P0-04 names each wrong field', async () => {
    const answer = await clinic.visitor().post('/auth/sign-in', { username: '' });
    expect(answer.status).toBe(422);
    expect(answer.body.code).toBe('check_fields');
    expect(Object.keys(answer.body.fields)).toEqual(['username', 'password']);
  });

  it('P0-04 refuses a body that is not JSON', async () => {
    const answer = await clinic
      .visitor()
      .send('POST', '/auth/sign-in', '{oops', { 'content-type': 'application/json' });
    expect(answer).toMatchObject({ status: 400, body: { code: 'bad_request' } });
  });

  it('P0-05 answers an unknown address in the common shape', async () => {
    expect(await clinic.visitor().get('/nothing')).toMatchObject({ status: 404, body: { code: 'not_found' } });
  });

  it('P0-06 hides the details of an unexpected error', async () => {
    vi.spyOn(clinic.database.setting, 'findMany').mockRejectedValueOnce(new Error('private detail'));
    const answer = await clinic.visitor().get('/clinic');
    expect(answer.status).toBe(500);
    expect(answer.body.code).toBe('server_error');
    expect(answer.body.details.reference).toMatch(/^[0-9a-f-]{36}$/);
    expect(answer.raw).not.toContain('private');
  });

  it('P0-07 sends security headers and forbids stored copies', async () => {
    const { headers } = await clinic.visitor().get('/clinic');
    expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('P0-08 documents every endpoint', async () => {
    const { body } = await clinic.visitor().get('/docs.json');
    const operations = Object.values(body.paths).flatMap((path) => Object.values(path as object));
    expect(operations.length).toBeGreaterThan(10);
    expect(operations.filter(({ summary, tags }) => !summary || !tags?.length)).toEqual([]);
    expect((await clinic.visitor().get('/docs')).status).toBe(200);
  });

  it.each(frequent)('P0-09 $name can use its index', async ({ table, index, sql }) => {
    const plan = await clinic.database.$queryRawUnsafe<{ table: string; possible_keys: string }[]>(`EXPLAIN ${sql}`);
    const row = plan.find((step) => step.table === table);
    expect(row?.possible_keys?.split(',')).toContain(index);
  });

  it('P0-10 the migrations build exactly the schema file', () => {
    const args = ['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'];
    expect(() => execFileSync('npx', ['prisma', ...args], { stdio: 'pipe' })).not.toThrow();
  });

  it('P0-11 keeps clinic hours through daylight saving', () => {
    const zone = 'Africa/Cairo';
    expect(momentAt('2026-01-15', 600, zone).toISOString()).toBe('2026-01-15T08:00:00.000Z');
    expect(momentAt('2026-07-15', 600, zone).toISOString()).toBe('2026-07-15T07:00:00.000Z');
    expect(localMinute(new Date('2026-07-15T07:00:00Z'), zone)).toBe(600);
    expect(localDay(new Date('2026-07-15T21:30:00Z'), zone)).toBe('2026-07-16');
    // Egypt moves its clocks on the last Friday of April, so that day has 23 hours.
    const { from, to } = dayBounds('2026-04-24', zone);
    expect((to.getTime() - from.getTime()) / 3_600_000).toBe(23);
    expect(weekday('2026-04-24')).toBe(5);
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('P0-12 tries again after a deadlock', async () => {
    const { database } = clinic;
    let runs = 0;
    const cross = (first: number, second: number) =>
      database.write(async (tx) => {
        runs++;
        await tx.$queryRaw`SELECT id FROM patients WHERE id = ${first} FOR UPDATE`;
        await new Promise((resolve) => setTimeout(resolve, 150));
        await tx.$queryRaw`SELECT id FROM patients WHERE id = ${second} FOR UPDATE`;
        return 'done';
      });
    expect(await Promise.all([cross(1, 2), cross(2, 1)])).toEqual(['done', 'done']);
    expect(runs).toBeGreaterThan(2);
  });
});

describe('phase 0: access rules', () => {
  it('P1-11 does not start with an endpoint that forgot its rule', async () => {
    @Controller('open')
    class Forgotten {
      @Get()
      door() {}
    }
    const { AppModule } = await import('../src/app.module.js');
    @Module({ imports: [AppModule], controllers: [Forgotten] })
    class Wrong {}

    const { createApp } = await import('../src/app.js');
    const app = await createApp(Wrong, []);
    await expect(app.init()).rejects.toThrow('Forgotten.door does not say who may use it');
    expect(Public).toBeDefined();
  });
});
