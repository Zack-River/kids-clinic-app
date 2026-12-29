/** Puts the invented clinic back as it was. Refused outside demo mode. */
import { AppConfig } from '../src/config.js';
import { databaseAdapter } from '../src/database/client.js';
import { fillDemo } from '../src/demo/clinic.js';
import { emptyDatabase } from '../src/demo/empty.js';
import { fillMonth } from '../src/demo/month.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

const config = new AppConfig();
if (!config.demo) throw new Error('Refused: this is not a demo clinic');
const database = new PrismaClient({ adapter: databaseAdapter(process.env.DATABASE_URL!) });
await emptyDatabase(database);
await fillDemo(database);
await fillMonth(database, config.timezone);
await database.$disconnect();
console.log('The invented clinic is ready.');
