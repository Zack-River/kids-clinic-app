import { Injectable } from '@nestjs/common';
import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const Environment = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  APP_KEY: z.string().regex(/^[0-9a-f]{64}$/, 'APP_KEY must be 64 hex characters: openssl rand -hex 32'),
  PORT: z.coerce.number().default(4000),
  CLINIC_TIMEZONE: z.string().default('Africa/Cairo'),
  PHONE_COUNTRY: z.string().regex(/^\d+$/).default('20'),
  DEMO_MODE: flag.default(false),
  COOKIE_SECURE: flag.default(true),
  FILES_PATH: z.string().default('/data/files'),
  BACKUPS_PATH: z.string().default('/data/backups'),
  PUBLIC_URL: z.string().default('http://localhost:5173'),
  /** demo sends nothing to anyone. none leaves reminders for reception to give by phone. */
  MESSAGES: z.enum(['none', 'demo']).default('none'),
  RUN_JOBS: flag.default(true),
  ALERT_URL: z.string().optional(),
});

/** Every setting the server reads from its environment, checked once at the start. */
@Injectable()
export class AppConfig {
  private readonly env = Environment.parse(process.env);

  readonly databaseUrl = this.env.DATABASE_URL;
  readonly redisUrl = this.env.REDIS_URL;
  readonly key = Buffer.from(this.env.APP_KEY, 'hex');
  readonly port = this.env.PORT;
  readonly timezone = this.env.CLINIC_TIMEZONE;
  readonly phoneCountry = this.env.PHONE_COUNTRY;
  readonly cookieSecure = this.env.COOKIE_SECURE;
  readonly filesPath = this.env.FILES_PATH;
  readonly backupsPath = this.env.BACKUPS_PATH;
  readonly publicUrl = this.env.PUBLIC_URL;
  readonly messages = this.env.MESSAGES;
  readonly runJobs = this.env.RUN_JOBS;
  readonly alertUrl = this.env.ALERT_URL;
  /** An invented clinic that anyone may enter. Never true where real children are. */
  demo = this.env.DEMO_MODE;
}
