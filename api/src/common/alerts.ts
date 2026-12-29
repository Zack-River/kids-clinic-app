import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../config.js';

/** Tells the owner of the server that something broke. Sends no patient details, and at most one a minute. */
@Injectable()
export class Alerts {
  private last = 0;

  constructor(private readonly config: AppConfig) {}

  send(text: string): void {
    if (!this.config.alertUrl || Date.now() - this.last < 60_000) return;
    this.last = Date.now();

    fetch(this.config.alertUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `Kids Clinic: ${text}` }),
      signal: AbortSignal.timeout(5000),
    }).catch((error: Error) => new Logger('Alerts').warn(error.message));
  }
}
