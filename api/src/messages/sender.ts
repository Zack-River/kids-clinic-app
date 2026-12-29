import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

export interface Outgoing {
  to: string;
  text: string;
  /** The same key means the same message, so a provider can drop a repeat. */
  key: string;
}

/** The one place that knows a message company. A real one is a new class here. */
export abstract class Sender {
  /** False when there is nobody to send through: reception then calls instead. */
  abstract readonly ready: boolean;
  /** Returns the company's own number for the message. */
  abstract send(message: Outgoing): Promise<string>;
}

/** For tests: says that it sent, and sends nothing to anyone. */
@Injectable()
export class PretendSender extends Sender {
  readonly ready = true;
  send = async (): Promise<string> => `pretend-${randomUUID()}`;
}

@Injectable()
export class NoSender extends Sender {
  readonly ready = false;
  send = (): Promise<string> => Promise.reject(new Error('No message company is set up'));
}
