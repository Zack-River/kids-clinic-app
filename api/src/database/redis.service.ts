import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  constructor(config: ConfigService) {
    // Fail a request quickly while Redis is away, and keep reconnecting.
    super(config.getOrThrow<string>('REDIS_URL'), { maxRetriesPerRequest: 1 });
    this.on('error', (error) => new Logger('Redis').error(error.message));
  }

  onModuleDestroy(): void {
    this.disconnect();
  }
}
