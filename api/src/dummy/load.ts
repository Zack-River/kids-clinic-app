import { z } from 'zod';
import { hashPassword } from '../common/secret.js';
import { Redis } from 'ioredis';
import { endAllKept } from '../database/cache.service.js';
import { databaseAdapter } from '../database/client.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { fillClinic, inventedFooter, inventedPhones } from './clinic.js';
import { emptyDatabase } from './empty.js';
import { fillHospital, largeHospital, smallHospital } from './hospital.js';
import { fillPairs } from './medicines.js';
import { fillMonth } from './month.js';

interface Options {
  /** Every invented person signs in with it. */
  password: string;
  timezone: string;
  /** Deletes whatever the clinic holds first. */
  replace?: boolean;
  /** Adds wards, theatres, emergency and a laboratory, and takes nothing away. */
  hospital?: boolean;
  /** A thousand beds in place of a few wards. */
  large?: boolean;
  /** Adds the invented medicines that do not go together, and takes nothing away. */
  pairs?: boolean;
}

/** Builds the invented data again around the present moment, with the same parts as before. Refused when anyone real may be here. */
export async function renewDummyData(
  database: PrismaClient,
  { password, timezone }: Pick<Options, 'password' | 'timezone'>,
): Promise<void> {
  const footer = await database.setting.findUnique({ where: { key: 'print_footer' } });
  const real = await database.guardian.count({
    where: { NOT: { OR: inventedPhones.map((start) => ({ phone: { startsWith: start } })) } },
  });
  if (footer?.value !== inventedFooter || real > 0)
    throw new Error('This clinic is empty or may hold real people. Only invented data can be renewed.');
  const hospital = (await database.room.count()) > 0;
  const large = (await database.theatre.count()) > smallHospital.theatres * 5;
  await loadDummyData(database, { password, timezone, replace: true, hospital, large });
}

/** Fills the clinic with invented people and a month of work. Refused when there is data already, unless told to replace it. */
export async function loadDummyData(
  database: PrismaClient,
  { password, timezone, replace, hospital, large, pairs }: Options,
): Promise<void> {
  const isFull = (await database.user.count()) > 0 || (await database.patient.count()) > 0;
  const passwordHash = await hashPassword(password);
  const size = large ? largeHospital : smallHospital;
  if ((hospital || pairs) && isFull && !replace) {
    const footer = await database.setting.findUnique({ where: { key: 'print_footer' } });
    if (footer?.value !== inventedFooter)
      throw new Error('This clinic holds real data. Invented patients are never added to it.');
    if (pairs) await database.$transaction(fillPairs);
    if (hospital) await fillHospital(database, { timezone, passwordHash, size });
    return;
  }
  if (!replace && isFull) {
    throw new Error('This clinic already holds data. Add --replace to DELETE all of it and load the dummy data.');
  }
  await emptyDatabase(database);
  await fillClinic(database, passwordHash, timezone);
  await fillMonth(database, timezone);
  if (hospital) await fillHospital(database, { timezone, passwordHash, size });
}

if (import.meta.main) {
  const password = z.string().min(10).safeParse(process.env.DUMMY_PASSWORD);
  if (!password.success) {
    console.error('Set DUMMY_PASSWORD in .env first: 10 characters or more.');
    process.exit(1);
  }
  const database = new PrismaClient({ adapter: databaseAdapter(process.env.DATABASE_URL!) });
  try {
    const options = { password: password.data, timezone: process.env.CLINIC_TIMEZONE ?? 'Africa/Cairo' };
    if (process.argv.includes('--renew')) await renewDummyData(database, options);
    else
      await loadDummyData(database, {
        ...options,
        replace: process.argv.includes('--replace'),
        hospital: process.argv.includes('--hospital'),
        large: process.argv.includes('--large'),
        pairs: process.argv.includes('--pairs'),
      });
    // The running server must not go on showing what was there before.
    if (process.env.REDIS_URL) {
      const redis = new Redis(process.env.REDIS_URL);
      await endAllKept(redis);
      redis.disconnect();
    }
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
