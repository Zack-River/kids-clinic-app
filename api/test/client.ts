import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../src/app.js';
import { COOKIE } from '../src/auth/session.service.js';
import { AppConfig } from '../src/config.js';
import { DatabaseService } from '../src/database/database.service.js';
import { RedisService } from '../src/database/redis.service.js';
import type { Role } from '../src/generated/prisma/enums.js';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface Answer<T = any> {
  status: number;
  body: T;
  headers: Record<string, unknown>;
  raw: string;
}

/** One browser: it keeps its own cookie. */
export class Client {
  cookie?: string;

  constructor(
    private readonly app: NestFastifyApplication,
    private readonly address = '10.0.0.1',
  ) {}

  async send(method: Method, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const reply = await this.app.inject({
      method,
      url: `/api${url}`,
      payload: body as object,
      remoteAddress: this.address,
      headers: { ...(this.cookie ? { cookie: `${COOKIE}=${this.cookie}` } : {}), ...headers },
    });
    const cookie = reply.cookies.find(({ name }) => name === COOKIE);
    if (cookie) this.cookie = cookie.value || undefined;
    const isJson = String(reply.headers['content-type']).includes('json');
    return {
      status: reply.statusCode,
      body: isJson ? reply.json() : reply.body,
      headers: reply.headers,
      raw: reply.body,
    };
  }

  get = (url: string) => this.send('GET', url);
  post = (url: string, body: unknown = {}) => this.send('POST', url, body);
  patch = (url: string, body: unknown) => this.send('PATCH', url, body);
  put = (url: string, body: unknown) => this.send('PUT', url, body);
}

/** The whole server, and a way into the invented clinic as anyone. */
export class TestClinic {
  readonly database: DatabaseService;
  readonly redis: RedisService;
  readonly config: AppConfig;

  private constructor(readonly app: NestFastifyApplication) {
    this.database = app.get(DatabaseService);
    this.redis = app.get(RedisService);
    this.config = app.get(AppConfig);
  }

  static async open(): Promise<TestClinic> {
    const app = await createApp(undefined, []);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    return new TestClinic(app);
  }

  close = () => this.app.close();
  visitor = (address?: string) => new Client(this.app, address);

  async as(role: Role): Promise<Client> {
    const client = this.visitor();
    await this.inDemo(() => client.post('/auth/demo', { role }));
    return client;
  }

  async inDemo<T>(work: () => Promise<T>): Promise<T> {
    this.config.demo = true;
    try {
      return await work();
    } finally {
      this.config.demo = false;
    }
  }
}
