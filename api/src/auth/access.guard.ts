import { type CanActivate, type ExecutionContext, Injectable, type OnModuleInit } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { forbidden, Problem } from '../common/problem.js';
import { ACCESS, type Access } from './access.js';
import { GateDoorService } from './gate-door.service.js';
import { SessionService } from './session.service.js';

@Injectable()
export class AccessGuard implements CanActivate, OnModuleInit {
  constructor(
    private readonly reflector: Reflector,
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly sessions: SessionService,
    private readonly gates: GateDoorService,
  ) {}

  /** A forgotten access rule stops the server instead of opening a door. */
  onModuleInit(): void {
    for (const { instance, metatype } of this.discovery.getControllers()) {
      const methods = Object.getPrototypeOf(instance) as Record<string, object>;
      for (const name of this.scanner.getAllMethodNames(methods)) {
        const isRoute = Reflect.hasMetadata('path', methods[name]);
        if (isRoute && !Reflect.hasMetadata(ACCESS, methods[name])) {
          throw new Error(`${metatype?.name}.${name} does not say who may use it.`);
        }
      }
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const access = this.reflector.get<Access>(ACCESS, context.getHandler());

    // Browsers send this header themselves, and a page cannot fake it.
    const from = request.headers['sec-fetch-site'];
    if (request.method !== 'GET' && from && from !== 'same-origin' && from !== 'none') throw forbidden('other_website');

    if (access === 'public') return true;
    if (access === 'gate') {
      request.gate = await this.gates.gate(request);
      if (!request.gate) throw forbidden('gate_closed');
      return true;
    }

    const actor = await this.sessions.actor(request);
    if (!actor) throw new Problem('sign_in_needed', 401);
    request.actor = actor;

    if (access === 'guardian') {
      if (actor.kind !== 'guardian') throw forbidden();
      return true;
    }
    if (actor.kind !== 'staff') throw forbidden();
    if (access === 'staff') return true;
    if (actor.mustChangePassword) throw forbidden('password_change_needed');
    if (!actor.can.has(access)) throw forbidden();
    return true;
  }
}
