import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type {
  AuthUser,
  ConversationMessage,
  ConversationSummary,
  WhatsAppConversationDetail,
  WhatsAppConversationSummary,
  WhatsAppLastMessage,
  WhatsAppMessageLog,
  WhatsAppStatus,
} from '@erp/shared-types';
import { ValidationException } from '../../common/validation/validation.exception';
import { ConversationService } from '../ai/conversations/conversation.service';
import { isValidTwilioSignature, formParams } from './twilio.signature';
import { WHATSAPP_SENDER, WhatsAppSendError, type OutgoingWhatsApp, type WhatsAppSender } from './twilio.sender';
import { isWhatsAppConfigured, statusCallbackUrl, TWILIO_SANDBOX_NUMBER, whatsappConfig } from './whatsapp.config';
import { WhatsAppEnquiries } from './whatsapp.leads';
import { WHATSAPP_LOG, type WhatsAppLogStore } from './whatsapp.log';
import {
  isLaterStatus,
  maskNumber,
  NOTICES,
  parseInbound,
  parseStatus,
  SERVICE_WINDOW_MS,
  splitForWhatsApp,
  toWhatsAppText,
  wantsPerson,
  type InboundWhatsApp,
} from './whatsapp.messages';

export const WHATSAPP_CLOCK = Symbol('WHATSAPP_CLOCK');
/** Wait before the one retry of a send (tests set it to 0). */
export const WHATSAPP_RETRY_DELAY_MS = Symbol('WHATSAPP_RETRY_DELAY_MS');

const CHANNEL = 'whatsapp';
const CONTENT_SID = /^HX[0-9a-fA-F]{32}$/;
const RETRY_DELAY_MS = 1000;
/** An automatic follow-up waits until the customer has been quiet this long. */
const QUIET_MS = 3 * 60 * 60_000;

/** sent: the message went. staff: a person must do it. waiting: not now (window closed, staff have taken over, too soon). */
export type FollowUpResult = { status: 'sent'; text: string } | { status: 'staff' | 'waiting' };

/**
 * WhatsApp through Twilio. Owns the transport only: webhook checks, duplicates, sending, delivery status, the 24-hour
 * window and handover notices. Everything about agents and history goes through the AI-3 ConversationService, so this
 * module knows nothing of agents, prompts or Claude.
 *
 * Incoming messages are acknowledged at once and answered in the background (Twilio waits only 15 seconds); each
 * customer's messages are handled one at a time, in order.
 */
@Injectable()
export class WhatsAppService implements OnApplicationShutdown {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly queues = new Map<string, Promise<void>>();
  private readonly pending = new Set<Promise<void>>();
  private readonly now: () => Date;

  constructor(
    @Inject(whatsappConfig.KEY) private readonly config: ConfigType<typeof whatsappConfig>,
    @Inject(WHATSAPP_SENDER) private readonly sender: WhatsAppSender,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsAppLogStore,
    private readonly conversations: ConversationService,
    @Optional() @Inject(WHATSAPP_CLOCK) clock?: () => Date,
    @Optional() @Inject(WHATSAPP_RETRY_DELAY_MS) private readonly retryDelayMs = RETRY_DELAY_MS,
    /** Adds unknown numbers as leads and notes follow-ups; left out in some tests. */
    @Optional() private readonly enquiries?: WhatsAppEnquiries,
  ) {
    this.now = clock ?? (() => new Date());
  }

  get configured(): boolean {
    return isWhatsAppConfigured(this.config);
  }

  status(): WhatsAppStatus {
    return {
      configured: this.configured,
      sandbox: this.config.number === TWILIO_SANDBOX_NUMBER,
      number: this.config.number,
      webhookUrl: this.config.webhookUrl,
      statusCallbackUrl: statusCallbackUrl(this.config),
    };
  }

  // ------------------------------------------------------------------ webhooks

  /** The webhook's form fields, if Twilio signed them for this URL; 403 otherwise (and while WhatsApp is not set up). */
  verify(kind: 'incoming' | 'status', body: unknown, signature: string | undefined): Record<string, string> {
    if (!this.configured) throw new ForbiddenException('WhatsApp is not set up on this server');
    const params = formParams(body);
    const url = kind === 'incoming' ? this.config.webhookUrl : statusCallbackUrl(this.config);
    if (!params || !isValidTwilioSignature(this.config.authToken, url, params, signature)) {
      this.logger.warn(`Rejected a ${kind} webhook with a missing or invalid Twilio signature`);
      throw new ForbiddenException('Invalid Twilio signature');
    }
    return params;
  }

  /** Logs an incoming message once and answers it in the background. A repeated delivery of the same SID is ignored. */
  async receive(params: Record<string, string>): Promise<'accepted' | 'duplicate' | 'ignored'> {
    const inbound = parseInbound(params);
    if (!inbound) {
      this.logger.warn('Ignored a webhook that is not a WhatsApp message');
      return 'ignored';
    }
    const entry = await this.log.claimInbound(
      { sid: inbound.sid, direction: 'inbound', contact: inbound.contact, kind: inbound.kind, status: 'received' },
      this.now(),
    );
    if (!entry) {
      this.logger.log(`Duplicate webhook for ${inbound.sid} ignored`);
      return 'duplicate';
    }
    this.background(inbound.contact, () => this.answer(inbound, entry.id));
    return 'accepted';
  }

  /** Records Twilio's delivery status for a message we sent; failures are logged. Unknown SIDs are ignored. */
  async updateStatus(params: Record<string, string>): Promise<void> {
    const update = parseStatus(params);
    if (!update) return;
    const entry = await this.log.update({ sid: update.sid }, (current) =>
      current.direction === 'outbound' && isLaterStatus(update.status, current.status)
        ? { ...current, status: update.status, errorCode: update.errorCode, errorMessage: update.errorMessage, updatedAt: this.now().toISOString() }
        : current,
    );
    if (entry && (update.status === 'failed' || update.status === 'undelivered')) {
      this.logger.warn(`WhatsApp ${update.sid} to ${maskNumber(entry.contact)} ${update.status}: error ${update.errorCode ?? '-'} ${update.errorMessage ?? ''}`.trim());
    }
  }

  /** Waits for every message being answered (tests, and shutdown). */
  async drain(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.drain();
  }

  private background(contact: string, task: () => Promise<void>): void {
    const run = (this.queues.get(contact) ?? Promise.resolve()).then(task).catch((error: unknown) => {
      this.logger.error(`WhatsApp message from ${maskNumber(contact)} failed: ${error instanceof Error ? error.message : String(error)}`);
    });
    this.queues.set(contact, run);
    this.pending.add(run);
    void run.finally(() => {
      this.pending.delete(run);
      if (this.queues.get(contact) === run) this.queues.delete(contact);
    });
  }

  private async answer(inbound: InboundWhatsApp, logId: string): Promise<void> {
    try {
      if (inbound.kind === 'unsupported') {
        await this.setInbound(logId, { status: 'unsupported' });
        await this.deliver(inbound.contact, { body: NOTICES.unsupported }, 'notice');
        return;
      }
      // Before answering, so the new conversation is linked to the lead.
      await this.enquiries?.ensureLead(inbound.contact, inbound.profileName, inbound.text).catch((error: unknown) => {
        this.logger.warn(`Could not add ${maskNumber(inbound.contact)} as a lead: ${error instanceof Error ? error.message : String(error)}`);
      });
      const result = await this.conversations.receiveFromContact({
        channel: CHANNEL,
        contact: inbound.contact,
        text: inbound.text,
        requestHandover: wantsPerson(inbound.text),
      });
      const conversationId = result.conversation.id;
      await this.setInbound(logId, { status: result.reply ? 'answered' : 'handed_over', conversationId, messageId: result.message.id });
      if (result.reply) {
        await this.deliver(inbound.contact, { body: result.reply.text }, 'text', conversationId, result.reply.id);
      } else if (result.handoverStarted) {
        const notice = result.handover?.reason === 'requested' ? NOTICES.handover : NOTICES.unavailable;
        const { message } = await this.conversations.addReply(conversationId, CHANNEL, notice, 'system');
        await this.deliver(inbound.contact, { body: notice }, 'notice', conversationId, message.id);
      }
      await this.noteFollowUp(inbound.contact, conversationId);
    } catch (error) {
      await this.setInbound(logId, { status: 'failed', errorMessage: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  /** After the customer has their answer, also when staff have taken over. A failure only means no follow-up is noted. */
  private async noteFollowUp(contact: string, conversationId: string): Promise<void> {
    if (!this.enquiries) return;
    try {
      const { messages } = await this.conversations.getForChannel(conversationId, CHANNEL);
      await this.enquiries.noteFollowUp(contact, messages);
    } catch (error) {
      this.logger.warn(`No follow-up noted for ${maskNumber(contact)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async setInbound(id: string, change: Partial<WhatsAppMessageLog>): Promise<void> {
    await this.log.update({ id }, (current) => ({ ...current, ...change, updatedAt: this.now().toISOString() }));
  }

  /**
   * Sends a message (split when longer than WhatsApp allows) and logs each part. Busy or unreachable Twilio is
   * retried once; a failure is logged and recorded, never thrown. True when every part was accepted by Twilio.
   */
  private async deliver(
    contact: string,
    content: Pick<OutgoingWhatsApp, 'body' | 'contentSid' | 'contentVariables'>,
    kind: WhatsAppMessageLog['kind'],
    conversationId?: string,
    messageId?: string,
  ): Promise<boolean> {
    const parts: Pick<OutgoingWhatsApp, 'body' | 'contentSid' | 'contentVariables'>[] = content.contentSid ? [content] : splitForWhatsApp(toWhatsAppText(content.body ?? '')).map((body) => ({ body }));
    let allSent = true;
    for (const part of parts) {
      const message: OutgoingWhatsApp = { to: contact, ...part, statusCallback: statusCallbackUrl(this.config) || undefined };
      const base = { direction: 'outbound' as const, contact, kind, conversationId, messageId };
      try {
        const sent = await this.sendWithRetry(message);
        const status = parseStatus({ MessageSid: sent.sid, MessageStatus: sent.status })?.status ?? 'queued';
        await this.log.add({ ...base, sid: sent.sid, status }, this.now());
      } catch (error) {
        allSent = false;
        const failure = error instanceof WhatsAppSendError ? error : new WhatsAppSendError(String(error), false);
        this.logger.warn(`WhatsApp to ${maskNumber(contact)} not sent: ${failure.message}`);
        await this.log.add({ ...base, sid: '', status: 'failed', errorCode: failure.code, errorMessage: failure.message }, this.now());
      }
    }
    return allSent;
  }

  private async sendWithRetry(message: OutgoingWhatsApp) {
    try {
      return await this.sender.send(message);
    } catch (error) {
      if (!(error instanceof WhatsAppSendError) || !error.retryable) throw error;
      await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
      return this.sender.send(message);
    }
  }

  // ------------------------------------------------------------------ staff

  async list(): Promise<WhatsAppConversationSummary[]> {
    const conversations = await Promise.all((await this.conversations.listForChannel(CHANNEL)).map((c) => this.conversations.getForChannel(c.id, CHANNEL)));
    const names = (await this.enquiries?.namesFor(conversations.map((c) => c.contact))) ?? new Map<string, string>();
    return Promise.all(conversations.map(async ({ messages, ...c }) => ({ ...c, ...this.inbox(messages, c, names), ...(await this.window(c)) })));
  }

  async get(id: string): Promise<WhatsAppConversationDetail> {
    const conversation = await this.conversations.getForChannel(id, CHANNEL);
    const names = (await this.enquiries?.namesFor([conversation.contact])) ?? new Map<string, string>();
    const deliveries = (await this.log.findByConversation(id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { ...conversation, ...this.inbox(conversation.messages, conversation, names), ...(await this.window(conversation)), deliveries };
  }

  /** A staff reply in free text: only inside the 24-hour window (409 after it). Hands the conversation to staff. */
  async reply(id: string, text: string, user: AuthUser): Promise<WhatsAppConversationDetail> {
    this.assertConfigured();
    const conversation = await this.conversations.getForChannel(id, CHANNEL);
    if (!(await this.window(conversation)).windowOpen) {
      throw new ConflictException('The 24-hour window has closed: WhatsApp allows only an approved template until the customer writes again');
    }
    const { message } = await this.conversations.addReply(id, CHANNEL, text, 'staff', user);
    const sent = await this.deliver(conversation.contact!, { body: message.text }, 'text', id, message.id);
    if (!sent) throw new BadGatewayException('The reply is saved but Twilio could not send it. See the delivery log.');
    return this.get(id);
  }

  /** MessengerPort: the conversation a message to this mobile number would join. 409 when WhatsApp does not allow one now. */
  async check(mobile: string): Promise<string> {
    this.assertConfigured();
    const conversation = await this.openConversation(mobile);
    if (!conversation) {
      throw new ConflictException('This person has not written on WhatsApp in the last 24 hours, so WhatsApp does not allow a message. Call them instead, or wait until they write');
    }
    return conversation.id;
  }

  /** MessengerPort: a message a staff member had the assistant write and confirmed. The agent keeps answering afterwards. */
  async send(mobile: string, text: string, user: AuthUser): Promise<string> {
    const id = await this.check(mobile);
    const { conversation, message } = await this.conversations.addReply(id, CHANNEL, text, 'agent', user);
    const sent = await this.deliver(conversation.contact!, { body: message.text }, 'text', id, message.id);
    if (!sent) throw new BadGatewayException('Twilio could not send the message. See the delivery log.');
    return id;
  }

  /** Writes and sends a due follow-up, in turn with the customer's own messages. `stillDue` is checked just before sending. */
  async followUp(mobile: string, purpose: string, stillDue: () => Promise<boolean>): Promise<FollowUpResult> {
    let result: FollowUpResult = { status: 'waiting' };
    if (!this.configured) return result;
    const contact = `+91${mobile}`;
    this.background(contact, async () => {
      const conversation = await this.openConversation(mobile);
      if (!conversation || conversation.handover) return;
      const { messages } = await this.conversations.getForChannel(conversation.id, CHANNEL);
      const last = messages.at(-1);
      if (!last || this.now().getTime() - Date.parse(last.at) < QUIET_MS || !(await stillDue())) return;
      const text = await this.conversations.composeFollowUp(conversation.id, CHANNEL, purpose);
      if (!text) {
        result = { status: 'staff' };
        return;
      }
      const { message } = await this.conversations.addReply(conversation.id, CHANNEL, text, 'agent');
      if (await this.deliver(contact, { body: message.text }, 'text', conversation.id, message.id)) result = { status: 'sent', text: message.text };
      // Already in the conversation: not tried again by itself.
      else result = { status: 'staff' };
    });
    await this.queues.get(contact);
    return result;
  }

  /** The number's active conversation while free text is allowed. */
  private async openConversation(mobile: string): Promise<ConversationSummary | undefined> {
    const contact = `+91${mobile}`;
    const conversation = (await this.conversations.listForChannel(CHANNEL)).find((c) => c.contact === contact && c.status === 'active');
    return conversation && (await this.window(conversation)).windowOpen ? conversation : undefined;
  }

  /** An approved template, allowed at any time (the way to reach a customer after the window). */
  async sendTemplate(id: string, contentSid: string, variables: string[], user: AuthUser): Promise<WhatsAppConversationDetail> {
    if (!CONTENT_SID.test(contentSid)) throw ValidationException.forField('contentSid', 'Enter a Twilio Content SID ("HX" and 32 characters)');
    this.assertConfigured();
    const conversation = await this.conversations.getForChannel(id, CHANNEL);
    const contentVariables = Object.fromEntries(variables.map((value, i) => [String(i + 1), value]));
    const summary = `Template ${contentSid}${variables.length > 0 ? ` (${variables.join(', ')})` : ''}`;
    const { message } = await this.conversations.addReply(id, CHANNEL, summary, 'staff', user);
    const sent = await this.deliver(conversation.contact!, { contentSid, contentVariables }, 'template', id, message.id);
    if (!sent) throw new BadGatewayException('The template is recorded but Twilio could not send it. See the delivery log.');
    return this.get(id);
  }

  /** Staff take over the conversation (the agent stops answering) or give it back to the agent. */
  async handover(id: string, on: boolean, user: AuthUser): Promise<WhatsAppConversationDetail> {
    await this.conversations.setHandover(id, CHANNEL, on, user);
    return this.get(id);
  }

  /**
   * What the inbox shows: the contact's CRM name, the latest message and whether staff owe a reply (handed over, and
   * the customer has written since the last staff or agent reply; automatic notices do not count as replies).
   */
  private inbox(messages: ConversationMessage[], conversation: ConversationSummary, names: Map<string, string>): Pick<WhatsAppConversationSummary, 'contactName' | 'lastMessage' | 'needsReply'> {
    const last = messages.at(-1);
    const from: WhatsAppLastMessage['from'] | undefined = !last ? undefined : last.role === 'user' ? 'customer' : (last.author ?? 'agent');
    const lastSaid = messages.filter((m) => m.author !== 'system').at(-1);
    return {
      contactName: conversation.contact ? names.get(conversation.contact) : undefined,
      lastMessage: last && from ? { from, text: last.text, at: last.at } : undefined,
      needsReply: Boolean(conversation.handover) && conversation.status === 'active' && lastSaid?.role === 'user',
    };
  }

  private assertConfigured(): void {
    if (!this.configured) throw new ServiceUnavailableException('WhatsApp is not set up on this server: set the TWILIO_ settings');
  }

  private async window(conversation: ConversationSummary): Promise<{ windowOpen: boolean; windowClosesAt?: string }> {
    const last = (await this.log.findByContact(conversation.contact ?? ''))
      .filter((e) => e.direction === 'inbound')
      .reduce<string | undefined>((latest, e) => (!latest || e.createdAt > latest ? e.createdAt : latest), undefined);
    if (!last) return { windowOpen: false };
    const closes = new Date(Date.parse(last) + SERVICE_WINDOW_MS);
    return { windowOpen: closes.getTime() > this.now().getTime(), windowClosesAt: closes.toISOString() };
  }
}
