import { Injectable } from '@nestjs/common';
import type { Tx } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';

type Values = Record<string, unknown>;

interface Who {
  kind?: 'staff' | 'guardian';
  id?: number;
  name: string;
  ip?: string;
}

export interface Entry {
  action: string;
  type?: string;
  id?: number;
  before?: Values;
  after?: Values;
}

const secret = /password|secret/i;
/** Noise that changes on every save. */
const skipped = new Set(['version', 'updatedAt', 'searchName']);

/** Keeps only what changed, with secrets blanked. */
export function changes(before: Values = {}, after: Values = {}): { old: Values; new: Values } {
  const result = { old: {} as Values, new: {} as Values };
  for (const [key, value] of Object.entries(after)) {
    if (skipped.has(key) || value === undefined || JSON.stringify(value) === JSON.stringify(before[key])) continue;
    result.old[key] = secret.test(key) ? '[hidden]' : (before[key] ?? null);
    result.new[key] = secret.test(key) ? '[hidden]' : value;
  }
  return result;
}

@Injectable()
export class AuditService {
  /** Written in the same transaction as the change, so neither exists alone. */
  async record(tx: Tx, who: Who, entry: Entry): Promise<void> {
    const changed = changes(entry.before, entry.after);
    if (entry.before && entry.after && Object.keys(changed.new).length === 0) return;
    const json = (values: Values) => (Object.keys(values).length ? (values as Prisma.InputJsonValue) : undefined);

    await tx.auditLog.create({
      data: {
        userId: who.kind === 'staff' ? who.id : undefined,
        guardianId: who.kind === 'guardian' ? who.id : undefined,
        actorName: who.name,
        ip: who.ip,
        action: entry.action,
        subjectType: entry.type,
        subjectId: entry.id,
        oldValues: json(changed.old),
        newValues: json(changed.new),
      },
    });
  }
}
