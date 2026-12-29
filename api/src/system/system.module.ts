import { Controller, Get, Module } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { BackupsService } from './backups.service.js';

@Section('Reports')
@Controller('reports')
export class SystemController {
  constructor(private readonly backups: BackupsService) {}

  @Can('report.read', 'Says whether the backups still arrive')
  @Get('system')
  async state() {
    return { backup: await this.backups.state() };
  }
}

@Module({ controllers: [SystemController], providers: [BackupsService], exports: [BackupsService] })
export class SystemModule {}
