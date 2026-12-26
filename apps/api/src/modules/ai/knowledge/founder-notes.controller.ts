import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, CreateFounderNoteRequest, FounderNote, FounderNoteSearch, UpdateFounderNoteRequest } from '@erp/shared-types';
import { RequirePermissions } from '../../../auth/auth.decorators';
import { list, ok } from '../../../common/http/responses';
import { ValidationPipe } from '../../../common/validation/validation.pipe';
import { FounderKnowledge } from './founder-knowledge.service';
import { createFounderNoteSchema, founderNoteSearchSchema, updateFounderNoteSchema } from './founder-notes.schema';

/** /api/ai/founder-notes: what the founder teaches the assistant. Administrators (the founder). */
@Controller('ai/founder-notes')
@RequirePermissions('ai:write')
export class FounderNotesController {
  constructor(private readonly knowledge: FounderKnowledge) {}

  @Get()
  async findAll(): Promise<ApiListResponse<FounderNote>> {
    return list(await this.knowledge.list());
  }

  @Post()
  async create(@Body(new ValidationPipe(createFounderNoteSchema, 'create')) body: CreateFounderNoteRequest): Promise<ApiResponse<FounderNote>> {
    return ok(await this.knowledge.create(body));
  }

  /** Which notes a customer's message would bring in: "Try a question". */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  async search(@Body(new ValidationPipe(founderNoteSearchSchema, 'create')) body: FounderNoteSearch) {
    return ok(await this.knowledge.search(body.text));
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body(new ValidationPipe(updateFounderNoteSchema, 'update')) body: UpdateFounderNoteRequest): Promise<ApiResponse<FounderNote>> {
    return ok(await this.knowledge.update(id, body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('ai:write', 'users:delete')
  async remove(@Param('id') id: string): Promise<void> {
    await this.knowledge.remove(id);
  }
}
