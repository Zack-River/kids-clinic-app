import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { seal, unseal } from '../common/secret.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from './database.service.js';
import { kept } from './kept.js';
import { RedisService } from './redis.service.js';

const versions = 'table-versions';
/** Raised to end every answer at once. */
const everything = '*';
/** Larger answers are not kept, so that the memory is never taken from the sign-ins that share it. */
const largest = 1_000_000;

/** For programs that change the database without the app, such as the one that loads the dummy data. */
export const endAllKept = (redis: Redis) => redis.hincrby(versions, everything, 1);

/**
 * Keeps answers that are slow to work out and asked for often. An answer belongs to the versions of the
 * tables it was read from. Every committed change raises the version of its table, so the next reader
 * works it out again and nobody sees an old bed. The time limit is only for answers that age by
 * themselves, such as "late since".
 *
 * Answers may hold names, so they are encrypted like every other secret. Without Redis they are simply
 * worked out each time.
 */
@Injectable()
export class CacheService implements OnModuleInit {
  private readonly working = new Map<string, Promise<unknown>>();
  /** Changes that Redis could not be told yet. Until then nothing kept is trusted. */
  private readonly untold = new Set<string>();

  constructor(
    private readonly config: AppConfig,
    private readonly redis: RedisService,
    database: DatabaseService,
  ) {
    database.onChange = (tables) => this.changed(tables);
  }

  /** `about` holds whatever else changes the answer, such as the ward or the dates. */
  async keep<T>(name: keyof typeof kept, about: unknown, work: () => Promise<T>): Promise<T> {
    const { seconds } = kept[name];
    const tables: readonly string[] = kept[name].tables;
    if (this.untold.size) await this.changed([]);
    if (this.untold.size) return work();
    const key = `kept:${name}:${JSON.stringify(about ?? null)}`;
    let stamp: string;
    let stored: string | null;
    try {
      const [numbers, text] = await Promise.all([
        this.redis.hmget(versions, everything, ...tables),
        this.redis.get(key),
      ]);
      stamp = numbers.map((one) => one ?? 0).join('.');
      stored = text;
    } catch {
      return work();
    }
    const old = stored && this.open<T>(stored, stamp);
    if (old) return old.value;

    // Many screens ask at the same moment after a change. One works it out, and the others wait for it.
    const task = `${key} ${stamp}`;
    const busy = this.working.get(task) as Promise<T> | undefined;
    if (busy) return busy;
    const started = work().then((value) => {
      const text = JSON.stringify({ stamp, value });
      if (text.length <= largest)
        void this.redis.set(key, seal(text, this.config.key), 'EX', seconds).catch(() => undefined);
      return value;
    });
    this.working.set(task, started);
    try {
      return await started;
    } finally {
      this.working.delete(task);
    }
  }

  /** A new version of the app may shape its answers differently, and a restore changes all tables. */
  onModuleInit = () => this.changed([everything]);

  private open<T>(stored: string, stamp: string): { value: T } | null {
    try {
      const found = JSON.parse(unseal(stored, this.config.key)) as { stamp: string; value: T };
      return found.stamp === stamp ? found : null;
    } catch {
      return null; // kept with another key
    }
  }

  private async changed(tables: string[]): Promise<void> {
    for (const table of tables) this.untold.add(table);
    const all = [...this.untold];
    if (!all.length) return;
    try {
      const change = this.redis.multi();
      for (const table of all) change.hincrby(versions, table, 1);
      await change.exec();
      for (const table of all) this.untold.delete(table);
    } catch {
      // Told again before the next answer is taken from memory.
    }
  }
}
