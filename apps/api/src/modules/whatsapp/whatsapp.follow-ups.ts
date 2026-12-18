import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { FollowUp } from '@erp/shared-types';
import { addDays, BUSINESS_TIME_ZONE, todayInIndia } from '../../common/dates';
import { CustomerMessenger } from '../ai/tools/customer-messenger';
import { ACTIVE_LEAD_STATUSES } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { FollowUpsRepository } from '../crm/follow-ups.repository';
import { FollowUpsService } from '../crm/follow-ups.service';
import { LeadsRepository } from '../crm/leads.repository';
import { WhatsAppService } from './whatsapp.service';

const EVERY_MS = 10 * 60_000;
/** Messages go out only between these hours, India time. */
const HOURS = { from: 9, to: 20 };
/** The next follow-up after an automatic one, for when the customer does not answer. */
const NEXT_IN_DAYS = 3;

export function isSendingHour(now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: BUSINESS_TIME_ZONE }).format(now));
  return hour >= HOURS.from && hour < HOURS.to;
}

/** Pending follow-ups by WhatsApp that are due. */
export function dueOnWhatsApp(followUps: FollowUp[], today: string): FollowUp[] {
  return followUps.filter((f) => f.status === 'pending' && f.kind !== 'todo' && f.channel === 'whatsapp' && f.dueOn <= today);
}

/**
 * Sends due WhatsApp follow-ups without staff: every ten minutes in working hours, the agent writes one from the
 * conversation and the follow-up's purpose, and the follow-up is completed through CRM with the next one planned.
 * It stays with staff when the customer cannot be messaged (WhatsAppService.followUp) or only staff can do it.
 */
@Injectable()
export class WhatsAppFollowUps implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(WhatsAppFollowUps.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  /** Left to staff, as last seen: not asked about again until the follow-up changes. */
  private readonly leftToStaff = new Map<string, string>();

  constructor(
    private readonly whatsapp: WhatsAppService,
    private readonly followUps: FollowUpsRepository,
    private readonly rules: FollowUpsService,
    private readonly leads: LeadsRepository,
    private readonly customers: CustomersRepository,
    private readonly messenger: CustomerMessenger,
  ) {}

  onModuleInit(): void {
    this.messenger.connect(this.whatsapp);
    if (!this.whatsapp.configured) return;
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** One round. Returns the IDs of the follow-ups sent. */
  async run(now: Date = new Date()): Promise<string[]> {
    if (this.running || !isSendingHour(now)) return [];
    this.running = true;
    const sent: string[] = [];
    try {
      for (const due of dueOnWhatsApp(await this.followUps.findAll(), todayInIndia(now))) {
        if (this.leftToStaff.get(due.id) === due.updatedAt) continue;
        try {
          if (await this.send(due, now)) sent.push(due.id);
        } catch (error) {
          this.logger.warn(`Follow-up ${due.id} not sent: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      this.logger.error(`Follow-ups could not be read: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
    return sent;
  }

  private async send(due: FollowUp, now: Date): Promise<boolean> {
    const lead = due.leadId ? await this.leads.findById(due.leadId) : undefined;
    if (lead && !ACTIVE_LEAD_STATUSES.includes(lead.status)) return false;
    const customer = due.customerId ? await this.customers.findById(due.customerId) : undefined;
    const mobile = lead?.phone ?? customer?.phone;
    if (!mobile) return false;

    const result = await this.whatsapp.followUp(mobile, due.purpose ?? 'Ask if they need anything else', async () => {
      const current = await this.followUps.findById(due.id);
      return current?.status === 'pending' && current.updatedAt === due.updatedAt;
    });
    if (result.status === 'staff') this.leftToStaff.set(due.id, due.updatedAt);
    if (result.status !== 'sent') return false;

    const { next } = await this.rules.complete(due.id, {
      outcome: `Sent on WhatsApp by the AI: ${result.text}`.slice(0, 1000),
      nextFollowUpOn: addDays(todayInIndia(now), NEXT_IN_DAYS),
    });
    // So the customer's next message updates it instead of adding another.
    if (next) await this.followUps.update(next.id, { fromWhatsApp: true });
    this.logger.log(`Follow-up ${due.id} sent on WhatsApp`);
    return true;
  }
}
