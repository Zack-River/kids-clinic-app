import { Controller, Get, HttpCode, Post, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiConsumes } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id } from '../common/input.js';
import { FilesService } from './files.service.js';

@Section('Files')
@Controller()
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Can('family.read', "Lists a patient's documents that you may open")
  @Get('patients/:id/files')
  list(@Id() id: number, @Me() me: StaffActor) {
    return this.files.list(me, id);
  }

  @Can('family.read', 'Adds a PDF, JPEG or PNG, up to 10 MB. Send kind, title and file')
  @ApiConsumes('multipart/form-data')
  @Post('patients/:id/files')
  add(@Id() id: number, @Req() request: FastifyRequest, @Me() me: StaffActor) {
    return this.files.add(me, id, request);
  }

  @Can('family.read', 'Opens a document, and logs it')
  @Get('files/:id')
  async open(@Id() id: number, @Me() me: StaffActor, @Res({ passthrough: true }) reply: FastifyReply) {
    const { file, stream } = await this.files.open(me, id);
    // A sandbox: whatever is inside the file cannot act as this website.
    reply.header('content-security-policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
    return new StreamableFile(stream, { type: file.mimeType, length: file.sizeBytes, disposition: 'inline' });
  }

  @Can('family.read', 'Archives a document')
  @Post('files/:id/archive')
  @HttpCode(204)
  archive(@Id() id: number, @Me() me: StaffActor) {
    return this.files.archive(me, id);
  }
}
