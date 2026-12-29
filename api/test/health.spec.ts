import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { RedisService } from '../src/database/redis.service.js';

describe('GET /health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  it('reports the database and Redis', () =>
    request(app.getHttpServer())
      .get('/health')
      .expect(200, { database: 'up', redis: 'up' }));

  it('fails when one of them is away', async () => {
    vi.spyOn(app.get(RedisService), 'ping').mockRejectedValueOnce(
      new Error('away'),
    );
    await request(app.getHttpServer())
      .get('/health')
      .expect(503, { database: 'up', redis: 'down' });
  });
});
