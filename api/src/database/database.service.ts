import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { AppConfig } from '../config.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { databaseAdapter } from './client.js';
import { watched } from './watched.js';

export type Tx = Prisma.TransactionClient;

const isDeadlock = (error: unknown): boolean =>
  (error as { code?: string }).code === 'P2034' || /deadlock found/i.test(String((error as Error).message));

@Injectable()
export class DatabaseService extends PrismaClient implements OnModuleDestroy {
  /** Hears which tables were changed, after each commit. */
  onChange: (tables: string[]) => Promise<void>;
  /** Hears which tables are read. Only a test listens. */
  onRead?: (tables: string[]) => void;

  constructor(config: AppConfig) {
    const heard: { by?: DatabaseService } = {};
    super({
      adapter: watched(
        databaseAdapter(config.databaseUrl),
        async (tables) => heard.by?.onChange(tables),
        (tables) => heard.by?.onRead?.(tables),
      ),
    });
    this.onChange = () => Promise.resolve();
    heard.by = this;
  }

  /**
   * All or nothing. Reads inside see what others have just finished,
   * so a check made after locking a row can be trusted.
   */
  async write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.$transaction(work, { isolationLevel: 'ReadCommitted', maxWait: 10_000, timeout: 15_000 });
      } catch (error) {
        if (attempt === 4 || !isDeadlock(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 20 * Math.random()));
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/** Holds a row until the transaction ends, so nobody else can decide about it meanwhile. */
export async function lock(
  tx: Tx,
  table:
    | 'users'
    | 'patients'
    | 'visits'
    | 'vaccine_batches'
    | 'prescriptions'
    | 'admissions'
    | 'beds'
    | 'rooms'
    | 'ward_medicines'
    | 'disease_cases'
    | 'theatres'
    | 'surgeries'
    | 'equipment'
    | 'emergency_cases'
    | 'test_orders'
    | 'bills',
  id: number,
) {
  const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM ${Prisma.raw(table)} WHERE id = ${id} FOR UPDATE`;
  return rows.length === 1;
}
