import { randomBytes } from 'node:crypto';
import { hashPassword } from './common/secret.js';
import { databaseAdapter } from './database/client.js';
import { PrismaClient } from './generated/prisma/client.js';
import { StaffInput } from './staff/staff.schemas.js';

/** The first account of a real clinic. Refused once anybody has one: owners add the others from the screens. */
export async function createFirstOwner(database: PrismaClient, input: unknown): Promise<string> {
  const owner = StaffInput.parse({ ...(input as object), role: 'OWNER' });
  const password = randomBytes(9).toString('base64url');
  const passwordHash = await hashPassword(password);
  await database.$transaction(
    async (tx) => {
      if (await tx.user.count())
        throw new Error('This clinic already has staff, so an owner adds accounts from the Staff page.');
      await tx.user.create({ data: { ...owner, passwordHash } });
    },
    { isolationLevel: 'Serializable' },
  );
  return password;
}

if (import.meta.main) {
  const [username, name, ...options] = process.argv.slice(2);
  if (!username || !name) {
    console.error('Use: node dist/first-owner.js <username> "<full name>" [--doctor]');
    process.exit(1);
  }
  const database = new PrismaClient({ adapter: databaseAdapter(process.env.DATABASE_URL!) });
  try {
    const password = await createFirstOwner(database, { username, name, isPractitioner: options.includes('--doctor') });
    console.log(
      `Username: ${username}\nFirst password: ${password}\nIt is shown once. You choose your own at the first sign-in.`,
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await database.$disconnect();
  }
}
