import { Global, Module } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { AccessGuard } from './access.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { GateDoorService } from './gate-door.service.js';
import { SessionService } from './session.service.js';

@Global()
@Module({
  imports: [DiscoveryModule],
  controllers: [AuthController],
  providers: [AuthService, SessionService, GateDoorService, { provide: APP_GUARD, useClass: AccessGuard }],
  exports: [SessionService, GateDoorService],
})
export class AuthModule {}
