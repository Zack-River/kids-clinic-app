/** Fills an empty database with the invented clinic. */
import { databaseAdapter } from '../src/database/client.js';
import { fillDemo } from '../src/demo/clinic.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

const database = new PrismaClient({ adapter: databaseAdapter(process.env.DATABASE_URL!) });
if (await database.user.count()) {
  console.log('The clinic already has data, so nothing was added.');
} else {
  await fillDemo(database);
  console.log('The invented clinic is ready.');
}
await database.$disconnect();
