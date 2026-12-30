import { execFileSync } from 'node:child_process';
import { Redis } from 'ioredis';
import { databaseAdapter } from '../src/database/client.js';
import { endAllKept } from '../src/database/cache.service.js';
import { emptyDatabase } from '../src/dummy/empty.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

/** The invented clinic again, for the files that come after one that changed much. */
export async function refill(address: string): Promise<void> {
  const database = new PrismaClient({ adapter: databaseAdapter(address) });
  await emptyDatabase(database);
  await database.$disconnect();
  execFileSync('node', ['--import', 'tsx', 'prisma/seed.ts'], {
    env: { ...process.env, DATABASE_URL: address },
    stdio: 'pipe',
  });
  const redis = new Redis(process.env.TEST_REDIS_URL!);
  await endAllKept(redis);
  redis.disconnect();
}

/** Empties the test database and loads the invented clinic through the real migrations. */
export default async function setup(): Promise<void> {
  const address = process.env.TEST_DATABASE_URL ?? '';
  if (!new URL(address).pathname.endsWith('_test')) {
    throw new Error('Tests empty their database, so its name must end in _test.');
  }

  const env = { ...process.env, DATABASE_URL: address };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });

  const redis = new Redis(process.env.TEST_REDIS_URL!);
  await redis.flushdb();
  redis.disconnect();

  await refill(address);
}
