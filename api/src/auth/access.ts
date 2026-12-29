import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Permission } from './permissions.js';

export const ACCESS = 'access';
export type Access = 'public' | 'staff' | 'guardian' | 'gate' | Permission;

const allow = (access: Access, summary: string, needs: string) =>
  applyDecorators(SetMetadata(ACCESS, access), ApiOperation({ summary, description: needs }));

/** Every endpoint carries exactly one of these, or the server does not start. */
export const Public = (summary: string) => allow('public', summary, 'Open to anyone.');
/** Any signed-in staff member, even before changing a first password. */
export const AnyStaff = (summary: string) => allow('staff', summary, 'Needs a staff session.');
export const Can = (permission: Permission, summary: string) =>
  allow(permission, summary, `Needs the permission ${permission}.`);
export const Parents = (summary: string) => allow('guardian', summary, 'Needs a parent session.');

/** Only an entrance screen that the clinic has opened. */
export const AtGate = (summary: string) => allow('gate', summary, 'Needs an open entrance screen.');

export const Section = (name: string) => ApiTags(name);
