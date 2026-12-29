import { Controller, Get } from '@nestjs/common';
import { Public, Section } from '../auth/access.js';
import { Problem } from '../common/problem.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';

@Section('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  @Public('Says whether the database and Redis answer')
  @Get()
  async check() {
    const state = (work: Promise<unknown>) =>
      work.then(
        () => 'up',
        () => 'down',
      );
    const [database, redis] = await Promise.all([state(this.database.$queryRaw`SELECT 1`), state(this.redis.ping())]);
    const report = { database, redis };
    if (database === 'down' || redis === 'down') throw new Problem('unhealthy', 503, undefined, report);
    return report;
  }
}
