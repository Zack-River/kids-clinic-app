import { Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { forbidden, notFound, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { AttachmentKind } from '../generated/prisma/enums.js';

export const maxFileSize = 10 * 1024 * 1024;

const FileFields = z.object({
  kind: z.enum(['CONSENT', 'LAB', 'SCAN', 'REFERRAL', 'OTHER']),
  title: z.string().trim().min(1).max(150),
  visitId: z.coerce.number().int().positive().optional(),
});

/** The type comes from the first bytes. The name and the browser's claim are not trusted. */
export function typeOf(bytes: Buffer): string | null {
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** Signed papers belong to the desk. Everything else is medical. */
const kindsFor = (actor: StaffActor): AttachmentKind[] => [
  ...(actor.can.has('family.write') ? (['CONSENT'] as const) : []),
  ...(actor.can.has('file.medical') ? (['CONSENT', 'LAB', 'SCAN', 'REFERRAL', 'OTHER'] as const) : []),
];

@Injectable()
export class FilesService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  list(actor: StaffActor, childId: number) {
    return this.database.attachment.findMany({
      where: { childId, kind: { in: kindsFor(actor) }, archivedAt: null },
      select: {
        id: true,
        kind: true,
        title: true,
        mimeType: true,
        sizeBytes: true,
        visitId: true,
        createdAt: true,
        uploadedBy: { select: { name: true } },
      },
      orderBy: { id: 'desc' },
    });
  }

  async add(actor: StaffActor, childId: number, request: FastifyRequest) {
    if (this.config.demo) throw forbidden('not_in_demo');
    if (!request.isMultipart()) throw new Problem('wrong_type', 415);
    const { fields, bytes } = await this.read(request);
    if (!kindsFor(actor).includes(fields.kind)) throw forbidden();
    const mimeType = typeOf(bytes);
    if (!mimeType) throw new Problem('check_fields', 422, { file: 'not_pdf_or_picture' });

    const path = join(String(new Date().getUTCFullYear()), randomUUID());
    const place = join(this.config.filesPath, path);
    await mkdir(dirname(place), { recursive: true });
    await writeFile(place, bytes, { flag: 'wx', mode: 0o600 });

    try {
      return await this.database.write(async (tx) => {
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const data = { ...fields, childId, path, mimeType, sizeBytes: bytes.length, sha256, uploadedById: actor.id };
        const file = await tx.attachment.create({ data });
        const after = { kind: fields.kind, title: fields.title };
        await this.audit.record(tx, actor, { action: 'created', type: 'Attachment', id: file.id, after });
        return { id: file.id };
      });
    } catch (error) {
      await rm(place, { force: true });
      throw error;
    }
  }

  async open(actor: StaffActor, id: number) {
    const file = await this.find(actor, id);
    await this.audit.record(this.database, actor, { action: 'opened', type: 'Attachment', id });
    return { file, stream: createReadStream(join(this.config.filesPath, file.path)) };
  }

  async archive(actor: StaffActor, id: number): Promise<void> {
    await this.find(actor, id);
    await this.database.write(async (tx) => {
      await tx.attachment.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.audit.record(tx, actor, { action: 'archived', type: 'Attachment', id });
    });
  }

  private async find(actor: StaffActor, id: number) {
    const file = await this.database.attachment.findFirst({
      where: { id, kind: { in: kindsFor(actor) }, archivedAt: null },
    });
    if (!file) throw notFound();
    return file;
  }

  private async read(request: FastifyRequest) {
    const values: Record<string, unknown> = {};
    let bytes: Buffer | undefined;
    for await (const part of request.parts({
      limits: { fileSize: maxFileSize, files: 1, fields: 5, fieldSize: 1000 },
    })) {
      if (part.type === 'file') bytes = await part.toBuffer();
      else values[part.fieldname] = part.value;
    }
    const parsed = FileFields.safeParse(values);
    const fields = Object.fromEntries(
      (parsed.error?.issues ?? []).map(({ path, code }) => [path.join('.'), code as string]),
    );
    if (!bytes?.length) fields.file = 'missing';
    if (!parsed.success || !bytes?.length) throw new Problem('check_fields', 422, fields);
    return { fields: parsed.data, bytes };
  }
}
