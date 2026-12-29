import { execFileSync } from 'node:child_process';
import { databaseAdapter } from '../src/database/client.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

/** Empties the test database and loads the invented clinic through the real migrations. */
export default async function setup(): Promise<void> {
  const address = process.env.TEST_DATABASE_URL ?? '';

  if (!new URL(address).pathname.endsWith('_test')) {
    throw new Error(
      'Tests empty their database, so its name must end in _test.',
    );
  }

  const env = { ...process.env, DATABASE_URL: address };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });

  const db = new PrismaClient({ adapter: databaseAdapter(address) });
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
    for (const { name } of tables)
      await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${name}\``);
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
  });
  await db.$disconnect();

  execFileSync('node', ['--import', 'tsx', 'prisma/seed.ts'], {
    env,
    stdio: 'pipe',
  });
}
