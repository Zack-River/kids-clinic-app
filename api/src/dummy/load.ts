import { z } from 'zod';
import { hashPassword } from '../common/secret.js';
import { databaseAdapter } from '../database/client.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { fillClinic } from './clinic.js';
import { emptyDatabase } from './empty.js';
import { fillMonth } from './month.js';

interface Options {
  /** Every invented person signs in with it. */
  password: string;
  timezone: string;
  /** Deletes whatever the clinic holds first. */
  replace?: boolean;
}

/** Fills the clinic with invented people and a month of work. Refused when there is data already, unless told to replace it. */
export async function loadDummyData(database: PrismaClient, { password, timezone, replace }: Options): Promise<void> {
  if (!replace && ((await database.user.count()) || (await database.patient.count()))) {
    throw new Error('This clinic already holds data. Add --replace to DELETE all of it and load the dummy data.');
  }
  const passwordHash = await hashPassword(password);
  await emptyDatabase(database);
  await fillClinic(database, passwordHash);
  await fillMonth(database, timezone);
}

if (import.meta.main) {
  const password = z.string().min(10).safeParse(process.env.DUMMY_PASSWORD);
  if (!password.success) {
    console.error('Set DUMMY_PASSWORD in .env first: 10 characters or more.');
    process.exit(1);
  }
  const database = new PrismaClient({ adapter: databaseAdapter(process.env.DATABASE_URL!) });
  try {
    await loadDummyData(database, {
      password: password.data,
      timezone: process.env.CLINIC_TIMEZONE ?? 'Africa/Cairo',
      replace: process.argv.includes('--replace'),
    });
    console.log(
      'The dummy data is ready. Sign in as owner, manager, doctor, nurse or reception, with DUMMY_PASSWORD from .env.',
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await database.$disconnect();
  }
}
