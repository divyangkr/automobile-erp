import { Body, Controller, Get, Header, Headers, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type {
  ApiListResponse,
  ApiResponse,
  AuthUser,
  QuotationForWhatsApp,
  QuotationView,
  WhatsAppConversationDetail,
  WhatsAppConversationSummary,
  WhatsAppReplyRequest,
  WhatsAppStatus,
  WhatsAppTemplateRequest,
} from '@erp/shared-types';
import { CurrentUser, Public, RequirePermissions } from '../../auth/auth.decorators';
import { SkipWriteLock } from '../../common/data/write-lock.interceptor';
import { list, ok } from '../../common/http/responses';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { ConversationIdPipe } from '../ai/conversations/conversation.controller';
import { whatsappReplySchema, whatsappTemplateSchema } from './whatsapp.schema';
import { WhatsAppQuotations } from './whatsapp.quotations';
import { WhatsAppService } from './whatsapp.service';

/** An empty TwiML answer: "received, nothing to say now". Replies go out through the REST API. */
const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

/**
 * Twilio's webhooks. Public (Twilio has no ERP sign-in) but every request must carry a valid X-Twilio-Signature
 * for the configured URL (403 otherwise). They answer at once; the reply follows in the background.
 */
@Controller('whatsapp/webhook')
@SkipWriteLock()
export class WhatsAppWebhookController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  @Post()
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Content-Type', 'text/xml')
  async incoming(@Body() body: unknown, @Headers('x-twilio-signature') signature?: string): Promise<string> {
    await this.whatsapp.receive(this.whatsapp.verify('incoming', body, signature));
    return EMPTY_TWIML;
  }

  @Post('status')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Content-Type', 'text/xml')
  async status(@Body() body: unknown, @Headers('x-twilio-signature') signature?: string): Promise<string> {
    await this.whatsapp.updateStatus(this.whatsapp.verify('status', body, signature));
    return EMPTY_TWIML;
  }
}

/**
 * Staff side of WhatsApp: conversations (customers:read), replies, templates and handover (customers:write), and the
 * set-up status (administrators). Sending waits for Twilio, so these routes skip the app-wide write queue.
 */
@Controller('whatsapp')
@SkipWriteLock()
export class WhatsAppController {
  constructor(
    private readonly whatsapp: WhatsAppService,
    private readonly quotations: WhatsAppQuotations,
  ) {}

  /** The message a quotation would be sent as, and whether it can be sent now. */
  @Get('quotations/:id')
  @RequirePermissions('bookings:write', 'customers:write')
  async quotation(@Param('id') id: string): Promise<ApiResponse<QuotationForWhatsApp>> {
    return ok(await this.quotations.preview(id));
  }

  /** Sends it and marks a draft sent. 409 when WhatsApp does not allow a message now. */
  @Post('quotations/:id/send')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('bookings:write', 'customers:write')
  async sendQuotation(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<QuotationView>> {
    return ok(await this.quotations.send(id, user));
  }

  @Get('status')
  @RequirePermissions('ai:write')
  status(): ApiResponse<WhatsAppStatus> {
    return ok(this.whatsapp.status());
  }

  @Get('conversations')
  @RequirePermissions('customers:read')
  async list(): Promise<ApiListResponse<WhatsAppConversationSummary>> {
    return list(await this.whatsapp.list());
  }

  @Get('conversations/:id')
  @RequirePermissions('customers:read')
  async findOne(@Param('id', ConversationIdPipe) id: string): Promise<ApiResponse<WhatsAppConversationDetail>> {
    return ok(await this.whatsapp.get(id));
  }

  @Post('conversations/:id/reply')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('customers:write')
  async reply(
    @Param('id', ConversationIdPipe) id: string,
    @Body(new ValidationPipe(whatsappReplySchema, 'create')) body: WhatsAppReplyRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<WhatsAppConversationDetail>> {
    return ok(await this.whatsapp.reply(id, body.message, user));
  }

  @Post('conversations/:id/template')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('customers:write')
  async template(
    @Param('id', ConversationIdPipe) id: string,
    @Body(new ValidationPipe(whatsappTemplateSchema, 'create')) body: WhatsAppTemplateRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ApiResponse<WhatsAppConversationDetail>> {
    return ok(await this.whatsapp.sendTemplate(id, body.contentSid, body.variables ?? [], user));
  }

  @Post('conversations/:id/handover')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('customers:write')
  async takeOver(@Param('id', ConversationIdPipe) id: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<WhatsAppConversationDetail>> {
    return ok(await this.whatsapp.handover(id, true, user));
  }

  @Post('conversations/:id/resume')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('customers:write')
  async resume(@Param('id', ConversationIdPipe) id: string, @CurrentUser() user: AuthUser): Promise<ApiResponse<WhatsAppConversationDetail>> {
    return ok(await this.whatsapp.handover(id, false, user));
  }
}
