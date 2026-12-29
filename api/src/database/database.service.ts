import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '../generated/prisma/client.js';
import { databaseAdapter } from './client.js';

@Injectable()
export class DatabaseService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService) {
    super({
      adapter: databaseAdapter(config.getOrThrow<string>('DATABASE_URL')),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
