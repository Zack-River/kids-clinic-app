import type { FastifyReply } from 'fastify';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../src/app.js';
import type { Actor } from '../src/auth/actor.js';
import { COOKIE, SessionService } from '../src/auth/session.service.js';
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

  /** A session of that role, opened without the slow password check. The sign-in itself has its own tests. */
  async as(role: Role): Promise<Client> {
    const user = await this.database.user.findFirstOrThrow({ where: { role, isActive: true }, orderBy: { id: 'asc' } });
    return this.open('staff', user.id, user.passwordHash);
  }

  async asParent(address?: string): Promise<Client> {
    const { id, phone } = await this.database.guardian.findFirstOrThrow({
      where: { phone: { not: null } },
      orderBy: { id: 'asc' },
    });
    return this.open('guardian', id, phone!, address);
  }

  private async open(kind: Actor['kind'], id: number, secret: string, address?: string): Promise<Client> {
    const client = this.visitor(address);
    const reply = { setCookie: (_name: string, value: string) => void (client.cookie = value) };
    await this.app.get(SessionService).open(reply as unknown as FastifyReply, kind, id, secret);
    return client;
  }
}
