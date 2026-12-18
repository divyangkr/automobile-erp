import { ConflictException, HttpException, Injectable, type OnModuleInit } from '@nestjs/common';
import type { AuthUser, QuotationForWhatsApp, QuotationView } from '@erp/shared-types';
import { CustomerMessenger } from '../ai/tools/customer-messenger';
import { QuotationsService } from '../sales/quotations.service';
import { WhatsAppService } from './whatsapp.service';

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The quotation as the customer reads it. Fixed wording and the saved figures: no AI. Internal notes are left out. */
export function quotationMessage(q: QuotationView): string {
  const charges: [string, number][] = [
    ['Ex-showroom price', q.exShowroomPrice],
    ['Registration (RTO)', q.registrationCharges],
    ['Insurance', q.insuranceCharges],
    ['Accessories', q.accessoriesCharges],
    ['Extended warranty', q.extendedWarrantyCharges],
    ['Other charges', q.otherCharges],
  ];
  const missing = [q.registrationCharges === 0 && 'registration', q.insuranceCharges === 0 && 'insurance'].filter(Boolean);
  return [
    `Hello ${q.customerName}, here is your quotation from Demo Motors.`,
    [`*${q.model} ${q.variant}*${q.colour ? ` in ${q.colour}` : ''}`, `Quotation ${q.id}`].join('\n'),
    [
      ...charges.filter(([, amount]) => amount > 0).map(([label, amount]) => `- ${label}: ${rupees(amount)}`),
      ...(q.discount > 0 ? [`- Discount: −${rupees(q.discount)}`] : []),
      `*Total: ${rupees(q.totalAmount)}*`,
    ].join('\n'),
    `${missing.length > 0 ? `Not included: ${missing.join(' and ')}.\n` : ''}Valid until ${day(q.validUntil)}.`,
    'Reply here if you would like to go ahead or have any questions.',
  ].join('\n\n');
}

/**
 * Sends a quotation to its customer or lead on WhatsApp and marks it sent: as soon as it is made in Sales or by the
 * assistant, without asking. Also connects WhatsApp to the AI module's CustomerMessenger.
 */
@Injectable()
export class WhatsAppQuotations implements OnModuleInit {
  constructor(
    private readonly quotations: QuotationsService,
    private readonly whatsapp: WhatsAppService,
    private readonly messenger: CustomerMessenger,
  ) {}

  onModuleInit(): void {
    this.messenger.connect({
      check: (mobile) => this.whatsapp.check(mobile),
      send: (mobile, text, user) => this.whatsapp.send(mobile, text, user),
      sendQuotation: async (id, user) => void (await this.send(id, user)),
    });
  }

  /** What would be sent, and why it cannot be sent from here, if so. */
  async preview(id: string): Promise<QuotationForWhatsApp> {
    const q = await this.quotations.get(id);
    return { status: q.status, customerName: q.customerName, phone: q.customerPhone, text: quotationMessage(q), blocked: await this.blocked(q) };
  }

  async send(id: string, user: AuthUser): Promise<QuotationView> {
    const q = await this.quotations.get(id);
    const blocked = await this.blocked(q);
    if (blocked) throw new ConflictException(blocked);
    await this.whatsapp.send(q.customerPhone!, quotationMessage(q), user);
    return q.status === 'draft' ? this.quotations.setStatus(id, 'sent') : q;
  }

  private async blocked(q: QuotationView): Promise<string | undefined> {
    if (q.status !== 'draft' && q.status !== 'sent') return `This quotation is ${q.status}`;
    if (!q.customerPhone) return `${q.customerName} has no mobile number`;
    try {
      await this.whatsapp.check(q.customerPhone);
      return undefined;
    } catch (error) {
      if (error instanceof HttpException) return error.message;
      throw error;
    }
  }
}
