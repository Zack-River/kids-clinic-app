import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Role } from '../generated/prisma/enums.js';
import type { Permission } from './permissions.js';

export interface StaffActor {
  kind: 'staff';
  id: number;
  name: string;
  role: Role;
  can: Set<Permission>;
  mustChangePassword: boolean;
  ip: string;
}

export interface GuardianActor {
  kind: 'guardian';
  id: number;
  name: string;
  ip: string;
}

export type Actor = StaffActor | GuardianActor;

declare module 'fastify' {
  interface FastifyRequest {
    actor?: Actor;
  }
}

/** The person making the request. */
export const Me = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<FastifyRequest>().actor,
);
