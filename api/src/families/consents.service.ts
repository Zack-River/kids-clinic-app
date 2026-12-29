import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Actor } from '../auth/actor.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService } from '../database/database.service.js';
import type { ConsentPurpose } from '../generated/prisma/enums.js';
import { SettingsService } from '../settings/settings.service.js';
import { wordingFor } from './consent-wording.js';
import type { ConsentInput } from './families.schemas.js';

@Injectable()
export class ConsentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** The words a guardian or patient agrees to here. */
  async wording() {
    return wordingFor((await this.settings.read()).patients);
  }

  list(patientId: number) {
    return this.database.consent.findMany({
      where: { patientId },
      select: {
        id: true,
        guardianId: true,
        purpose: true,
        wordingVersion: true,
        givenAt: true,
        withdrawnAt: true,
        attachmentId: true,
        recordedBy: { select: { name: true } },
      },
      orderBy: { id: 'desc' },
    });
  }

  /** Recorded by staff from a signed paper, or given by the guardian in the portal. */
  async give(actor: Actor, patientId: number, input: ConsentInput) {
    const { version: wordingVersion } = await this.wording();
    return this.database.write(async (tx) => {
      const { guardianId, purpose, attachmentId } = input;
      const link = await tx.patientGuardian.findUnique({ where: { patientId_guardianId: { patientId, guardianId } } });
      if (!link) throw notFound();
      if (!link.canConsent) throw new Problem('cannot_consent');
      if (await tx.consent.count({ where: { patientId, guardianId, purpose, withdrawnAt: null } })) {
        throw new Problem('already_given', 409);
      }
      if (attachmentId && !(await tx.attachment.count({ where: { id: attachmentId, patientId, kind: 'CONSENT' } }))) {
        throw new Problem('check_fields', 422, { attachmentId: 'not_a_consent' });
      }
      const data = {
        patientId,
        guardianId,
        purpose,
        attachmentId,
        wordingVersion,
        givenAt: new Date(),
      };
      const consent = await tx.consent.create({
        data: { ...data, recordedById: actor.kind === 'staff' ? actor.id : null },
      });
      await this.audit.record(tx, actor, {
        action: 'consent_given',
        type: 'Patient',
        id: patientId,
        after: { guardianId, purpose },
      });
      return { id: consent.id };
    });
  }

  /** Also stops any reminder that relied on it. */
  withdraw(actor: Actor, id: number) {
    return this.database.write(async (tx) => {
      const own = actor.kind === 'guardian' ? { guardianId: actor.id } : {};
      const consent = await tx.consent.findFirst({ where: { id, ...own } });
      if (!consent) throw notFound();
      if (consent.withdrawnAt) return;
      await tx.consent.update({ where: { id }, data: { withdrawnAt: new Date() } });
      await tx.message.updateMany({ where: { consentId: id, status: 'WAITING' }, data: { status: 'CANCELLED' } });
      const { patientId, guardianId, purpose } = consent;
      await this.audit.record(tx, actor, {
        action: 'consent_withdrawn',
        type: 'Patient',
        id: patientId,
        after: { guardianId, purpose },
      });
    });
  }

  async has(patientId: number, purpose: ConsentPurpose): Promise<boolean> {
    return (await this.database.consent.count({ where: { patientId, purpose, withdrawnAt: null } })) > 0;
  }
}
