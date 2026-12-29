import { databaseAdapter } from '../src/database/client.js';
import { fillHospital } from '../src/dummy/hospital.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { refill } from './database.setup.js';

const address = process.env.DATABASE_URL!;

describe('the invented hospital', () => {
  afterAll(() => refill(address));

  it('fills every part, and leaves what was there', async () => {
    const db = new PrismaClient({ adapter: databaseAdapter(address) });
    const before = await db.visit.count();
    await fillHospital(db, { timezone: 'Africa/Cairo', passwordHash: 'x' });
    expect(await db.visit.count()).toBe(before);
    const counts = {
      beds: await db.bed.count(),
      inBed: await db.bedStay.count({ where: { status: 'OCCUPIED' } }),
      waiting: await db.admission.count({ where: { status: 'WAITING' } }),
      surgeries: await db.surgery.count(),
      emergencies: await db.emergencyCase.count(),
      tests: await db.testOrder.count(),
      bills: await db.bill.count(),
    };
    console.log(counts);
    for (const count of Object.values(counts)) expect(count).toBeGreaterThan(5);
    await expect(fillHospital(db, { timezone: 'Africa/Cairo', passwordHash: 'x' })).rejects.toThrow(
      'already has rooms',
    );
    await db.$disconnect();
  }, 60_000);
});
