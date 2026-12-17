import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, type PipeTransform, type StreamableFile } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  AuthUser,
  ConversationDetail,
  ConversationMessage,
  ConversationMessageRequest,
  ConversationSummary,
  ConversationTurn,
  CreateConversationRequest,
} from '@erp/shared-types';
import { CurrentUser } from '../../../auth/auth.decorators';
import { SkipWriteLock, UseWriteLock } from '../../../common/data/write-lock.interceptor';
import { list, ok } from '../../../common/http/responses';
import { ValidationException } from '../../../common/validation/validation.exception';
import { ValidationPipe } from '../../../common/validation/validation.pipe';
import { CONVERSATION_ID } from './conversation.safety';
import { conversationMessageSchema, createConversationSchema } from './conversation.schema';
import { ConversationService } from './conversation.service';
import { STREAM_TYPE, streamTurn } from './conversation.stream';

/** 400 for anything that is not a conversation ID, before any lookup. */
export class ConversationIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    if (typeof value !== 'string' || !CONVERSATION_ID.test(value)) throw ValidationException.forField('id', 'This is not a valid conversation ID');
    return value;
  }
}

/**
 * /api/ai/conversations: any signed-in user, for their own conversations only (the service checks the owner and the
 * agent's permissions). Left out of the app-wide write queue, as answers can take seconds and change nothing but
 * conversations; except confirm, which saves the lead or quotation the agent prepared.
 * Creating and messaging answer in one piece, or as it is written with `Accept: application/x-ndjson`.
 */
@Controller('ai/conversations')
@SkipWriteLock()
export class ConversationController {
  constructor(private readonly conversations: ConversationService) {}

  @Post()
  async create(
    @Body(new ValidationPipe(createConversationSchema, 'create')) body: CreateConversationRequest,
    @CurrentUser() user: AuthUser,
    @Headers('accept') accept?: string,
  ): Promise<ApiResponse<ConversationTurn> | StreamableFile> {
    if (accept?.includes(STREAM_TYPE)) return streamTurn((onProgress) => this.conversations.create(body, user, onProgress));
    return ok(await this.conversations.create(body, user));
  }

  @Get()
  async list(@CurrentUser() user: AuthUser): Promise<ApiListResponse<ConversationSummary>> {
    return list(await this.conversations.list(user));
  }

  @Get(':id')
  async findOne(@Param('id', ConversationIdPipe) id: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<ConversationDetail>> {
    return ok(await this.conversations.get(id, user));
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.OK)
  async send(
    @Param('id', ConversationIdPipe) id: string,
    @Body(new ValidationPipe(conversationMessageSchema, 'create')) body: ConversationMessageRequest,
    @CurrentUser() user: AuthUser,
    @Headers('accept') accept?: string,
  ): Promise<ApiResponse<ConversationTurn> | StreamableFile> {
    if (accept?.includes(STREAM_TYPE)) return streamTurn((onProgress) => this.conversations.send(id, body.message, user, onProgress));
    return ok(await this.conversations.send(id, body.message, user));
  }

  @Post(':id/messages/:messageId/confirm')
  @HttpCode(HttpStatus.OK)
  @UseWriteLock()
  async confirm(@Param('id', ConversationIdPipe) id: string, @Param('messageId') messageId: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<ConversationMessage>> {
    return ok(await this.conversations.decide(id, messageId, true, user));
  }

  /** In the queue too, so it cannot cross with a confirmation. */
  @Post(':id/messages/:messageId/cancel')
  @HttpCode(HttpStatus.OK)
  @UseWriteLock()
  async cancel(@Param('id', ConversationIdPipe) id: string, @Param('messageId') messageId: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<ConversationMessage>> {
    return ok(await this.conversations.decide(id, messageId, false, user));
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  async end(@Param('id', ConversationIdPipe) id: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<ConversationSummary>> {
    return ok(await this.conversations.end(id, user));
  }
}
