import { Injectable } from '@nestjs/common';
import { readdir } from 'node:fs/promises';
import { Alerts } from '../common/alerts.js';
import { AppConfig } from '../config.js';

const hour = 3_600_000;

/** Looks at the folder where backups arrive. Another container makes them, so this also notices when that one is dead. */
@Injectable()
export class BackupsService {
  constructor(
    private readonly config: AppConfig,
    private readonly alerts: Alerts,
  ) {}

  /** Made once a day, so more than 26 hours means that one is missing. A demo has nothing worth keeping. */
  async state(): Promise<{ state: 'off' | 'ok' | 'late'; last: Date | null }> {
    if (this.config.demo) return { state: 'off', last: null };
    const names = await readdir(this.config.backupsPath).catch(() => []);
    const moments = names.flatMap((name) => {
      const [, day, hours, minutes, seconds] = /^(\d{4}-\d\d-\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(name) ?? [];
      return day ? [Date.parse(`${day}T${hours}:${minutes}:${seconds}Z`)] : [];
    });
    const last = moments.length ? new Date(Math.max(...moments)) : null;
    return { state: last && Date.now() - last.getTime() < 26 * hour ? 'ok' : 'late', last };
  }

  async watch(): Promise<void> {
    const { state, last } = await this.state();
    if (state === 'late') this.alerts.send(`No backup since ${last?.toISOString() ?? 'the start'}`);
  }
}
