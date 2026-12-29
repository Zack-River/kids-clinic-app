import type { PrismaClient } from '../generated/prisma/client.js';

/** Removes every row a clinic writes and starts the numbers again. The growth tables and the list of major diseases come with the app and stay. The caller decides whether that is allowed. */
export async function emptyDatabase(database: PrismaClient): Promise<void> {
  const tables = await database.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name NOT IN ('_prisma_migrations', 'growth_references', 'diseases')`;
  await database.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      for (const { name } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${name}\``);
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    },
    { timeout: 60_000 },
  );
}
