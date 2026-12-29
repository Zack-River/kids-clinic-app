import { PrismaMariaDb } from '@prisma/adapter-mariadb';

/** The driver wants separate fields; the environment holds one address. */
export function databaseAdapter(address: string): PrismaMariaDb {
  const url = new URL(address);

  return new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 10,
    allowPublicKeyRetrieval: true,
  });
}
