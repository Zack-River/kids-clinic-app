import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { fillDemo } from './clinic.js';
import { emptyDatabase } from './empty.js';
import { fillMonth } from './month.js';

/** Puts the invented clinic back as it was. Real data is never touched. */
@Injectable()
export class ResetService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async run(): Promise<void> {
    if (!this.config.demo) throw new Error('Refused: this is not a demo clinic');
    await emptyDatabase(this.database);
    await fillDemo(this.database);
    await fillMonth(this.database, this.config.timezone);
  }
}
