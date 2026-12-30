import { Global, Module } from '@nestjs/common';
import { Alerts } from '../common/alerts.js';
import { AppConfig } from '../config.js';
import { CacheService } from './cache.service.js';
import { DatabaseService } from './database.service.js';
import { RedisService } from './redis.service.js';

/** What every feature may use. */
@Global()
@Module({
  providers: [AppConfig, DatabaseService, RedisService, CacheService, Alerts],
  exports: [AppConfig, DatabaseService, RedisService, CacheService, Alerts],
})
export class DatabaseModule {}
