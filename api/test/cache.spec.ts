import { CacheService } from '../src/database/cache.service.js';
import { kept } from '../src/database/kept.js';
import { changedTable, readTables } from '../src/database/watched.js';
import { fillHospital } from '../src/dummy/hospital.js';
import { type Client, TestClinic } from './client.js';
import { refill } from './database.setup.js';

const paths: Record<Exclude<keyof typeof kept, 'illnessModel'>, string> = {
  map: '/beds',
  alerts: '/ward/alerts',
  outlook: '/beds/outlook',
  diseases: '/ward/diseases',
  dashboard: '/reports/dashboard?from=2026-03-01&to=2026-03-31',
  theatreUse: '/surgeries/use?from=2026-01-01&to=2026-01-31',
  growth: '/warnings/growth',
  illness: '/warnings/illness',
  vaccineNeed: '/warnings/vaccines',
  lateVaccines: '/vaccines/late',
};
describe('phase 9: answers kept in Redis', () => {
  let clinic: TestClinic;
  let owner: Client;
  let cache: CacheService;
  beforeAll(async () => {
    clinic = await TestClinic.open();
    // An empty table hides what would have been read next to it, so every part must hold something.
    await fillHospital(clinic.database, { timezone: 'Africa/Cairo', passwordHash: 'x' });
    owner = await clinic.as('OWNER');
    cache = clinic.app.get(CacheService);
  }, 90_000);
  afterAll(async () => {
    await clinic.close();
    await refill(process.env.DATABASE_URL!);
  });
  const forget = async () => {
    const keys = await clinic.redis.keys('kept:*');
    if (keys.length) await clinic.redis.del(...keys);
  };
  /** The tables that answers are read from, without what the sign-in check reads around them. */
  const during = async (work: () => Promise<unknown>) => {
    const tables = new Set<string>();
    const listen = vi.spyOn(cache, 'keep').mockImplementation((name, about, find) =>
      keep(name, about, async () => {
        clinic.database.onRead = (names) => names.forEach((one) => tables.add(one));
        try {
          return await find();
        } finally {
          clinic.database.onRead = undefined;
        }
      }),
    );
    const keep = CacheService.prototype.keep.bind(cache);
    try {
      await work();
    } finally {
      listen.mockRestore();
    }
    return tables;
  };

  it.each(Object.entries(paths))('P9-09 %s names every table it reads, and is read once', async (name, path) => {
    await forget();
    let first: unknown;
    const real = await clinic.database.$queryRaw<{ name: string }[]>`
      SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'`;
    const isTable = new Set(real.map((one) => one.name));
    const read = await during(async () => {
      const answer = await owner.get(path);
      expect(answer.status).toBe(200);
      first = answer.body;
    });
    const declared: string[] = kept[name as keyof typeof kept].tables;
    const missing = [...read].filter((one) => isTable.has(one) && !declared.includes(one));
    expect(missing).toEqual([]);
    expect(declared.filter((one) => !isTable.has(one))).toEqual([]);

    const again = await during(async () => expect((await owner.get(path)).body).toEqual(first));
    expect([...again]).toEqual([]);
    expect(read.size).toBeGreaterThan(0);
  });

  it('P9-10 a committed change is seen by the next reader, and one taken back changes nothing', async () => {
    const { id } = await clinic.database.department.findFirstOrThrow();
    let worked = 0;
    const read = () =>
      cache.keep('outlook', 'test', async () => {
        worked++;
        return (await clinic.database.department.findUniqueOrThrow({ where: { id } })).nameEn;
      });
    const before = await read();
    expect([await read(), worked]).toEqual([before, 1]);

    const rename = (nameEn: string, fails = false) =>
      clinic.database.write(async (tx) => {
        await tx.department.update({ where: { id }, data: { nameEn } });
        // A reader in the middle still sees the old name, and must not keep it past the commit.
        expect(await read()).toBe(before);
        if (fails) throw new Error('taken back');
      });
    await expect(rename('Never', true)).rejects.toThrow('taken back');
    expect([await read(), worked]).toEqual([before, 1]);
    await rename('Renamed');
    expect([await read(), worked]).toEqual(['Renamed', 2]);
    await clinic.database.department.update({ where: { id }, data: { nameEn: before } });
    expect([await read(), worked]).toEqual([before, 3]);
  });

  it('P9-10 a new row, a deleted row and rows written together are all noticed, inside a transaction and outside', async () => {
    const heard: string[] = [];
    const listen = vi
      .spyOn(clinic.database, 'onChange')
      .mockImplementation(async (tables) => void heard.push(...tables));
    const told = async (work: () => Promise<unknown>) => {
      heard.length = 0;
      await work();
      return heard.includes('departments');
    };
    const data = (code: string) => ({ ...copy, nameEn: code, nameAr: code });
    const { id: _, ...copy } = await clinic.database.department.findFirstOrThrow();
    const { department } = clinic.database;
    const where = { nameEn: { startsWith: 'cache-' } };
    try {
      expect(await told(() => department.create({ data: data('cache-1') }))).toBe(true);
      expect(await told(() => department.createMany({ data: [data('cache-2'), data('cache-3')] }))).toBe(true);
      expect(await told(() => department.updateMany({ where, data: { nameAr: 'x' } }))).toBe(true);
      expect(await told(() => department.deleteMany({ where }))).toBe(true);
      expect(await told(() => clinic.database.write((tx) => tx.department.create({ data: data('cache-4') })))).toBe(
        true,
      );
      expect(await told(() => clinic.database.write((tx) => tx.department.deleteMany({ where })))).toBe(true);
      expect(await told(() => clinic.database.$executeRaw`UPDATE departments SET name_en = name_en WHERE id = 0`)).toBe(
        true,
      );
      expect(await told(() => department.findMany())).toBe(false);
    } finally {
      listen.mockRestore();
      await department.deleteMany({ where });
    }
  });

  it('P9-11 many who ask at once cause one piece of work, and names are not readable in Redis', async () => {
    await forget();
    let worked = 0;
    const slow = () =>
      cache.keep('outlook', 'many', async () => {
        worked++;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { patient: 'ليلى السرية' };
      });
    const answers = await Promise.all(Array.from({ length: 20 }, slow));
    expect(answers.every(({ patient }) => patient === 'ليلى السرية')).toBe(true);
    expect(worked).toBe(1);
    const key = 'kept:outlook:"many"';
    await expect.poll(() => clinic.redis.get(key)).toBeTruthy();
    expect(await clinic.redis.get(key)).not.toMatch(/ليلى|patient/);
    expect(await clinic.redis.ttl(key)).toBeGreaterThan(0);
  });

  it('P9-12 without Redis every answer is still right', async () => {
    await cache.keep('outlook', 'away', async () => 'old');
    const { hmget, multi } = clinic.redis;
    const away = () => Promise.reject(new Error('away'));
    Object.assign(clinic.redis, {
      hmget: away,
      multi: () => {
        throw new Error('away');
      },
    });
    try {
      const { id, nameEn } = await clinic.database.department.findFirstOrThrow();
      await clinic.database.department.update({ where: { id }, data: { nameEn } });
      expect(await cache.keep('outlook', 'away', async () => 'new')).toBe('new');
    } finally {
      Object.assign(clinic.redis, { hmget, multi });
    }
    // The change that Redis missed is told first, so the old answer never comes back.
    expect(await cache.keep('outlook', 'away', async () => 'new')).toBe('new');
  });

  it('P9-10 understands every kind of change that the app writes', () => {
    expect(changedTable('INSERT INTO `clinic`.`bed_stays` (`id`) VALUES (?)')).toBe('bed_stays');
    expect(changedTable('INSERT IGNORE INTO `visits` VALUES (1)')).toBe('visits');
    expect(changedTable('  update patients SET x = 1')).toBe('patients');
    expect(changedTable('DELETE FROM `clinic`.`diagnoses` WHERE 1=1')).toBe('diagnoses');
    expect(changedTable('SELECT 1 FROM visits FOR UPDATE')).toBeUndefined();
    expect(readTables('SELECT * FROM `clinic`.`beds` JOIN rooms r ON 1 LEFT JOIN `users` u ON 1')).toEqual([
      'beds',
      'rooms',
      'users',
    ]);
  });
});
