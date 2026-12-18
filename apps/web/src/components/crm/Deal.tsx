'use client';

import { useRouter } from 'next/navigation';
import type { BookingDetail, LeadView, Permission, QuotationView, SalesExecutive } from '@erp/shared-types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { RowMenu } from '@/components/ui/RowMenu';
import { SeeAll } from '@/components/ui/SeeAll';
import { NewInvoice } from '@/components/finance/NewInvoice';
import { AccountCard, DeliveryCard, VehicleCard, type BookingPanel, type Notice } from '@/components/sales/BookingPanels';
import { bookingNextStep } from '@/components/sales/BookingDetail';
import { NewQuotation } from '@/components/sales/NewQuotation';
import { ConvertForm } from '@/components/sales/QuotationDetail';
import { QuotationForm } from '@/components/sales/QuotationForm';
import { rupees } from '@/components/sales/shared';
import { getBooking, listCustomerBookings, listQuotations, setQuotationStatus } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { bookingOfLead } from '@/lib/crm/deals';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { QUOTATION_STATUS } from '@/lib/sales/labels';
import records from '@/components/ui/Records.module.css';

/**
 * The Sales side of a lead's deal: the quotations made for the lead (plus, once a customer, the customer's quotations
 * since the enquiry) and the booking it became.
 */
export function useDeal(lead: LeadView | undefined) {
  const { can } = useAuth();
  const customerId = lead?.customerId;
  const enabled = Boolean(lead) && can('bookings:read');
  const quotations = useApiQuery(
    async (signal) => {
      const [own, customers] = await Promise.all([
        listQuotations({ leadId: lead!.id }, signal),
        customerId ? listQuotations({ customerId }, signal) : Promise.resolve([]),
      ]);
      const ids = new Set(own.map((q) => q.id));
      return [...own, ...customers.filter((q) => !ids.has(q.id) && !q.leadId && q.quotationDate >= lead!.enquiryDate)];
    },
    [lead?.id, customerId, lead?.enquiryDate],
    { enabled, keepData: true },
  );
  const booking = useApiQuery(
    async (signal): Promise<BookingDetail | undefined> => {
      const found = bookingOfLead(lead!, [lead!], await listCustomerBookings(customerId!, signal));
      return found ? getBooking(found.id, signal) : undefined;
    },
    [customerId, lead?.id, lead?.status],
    { enabled: enabled && Boolean(customerId) && lead?.status === 'converted', keepData: true },
  );
  const reload = () => {
    quotations.reload();
    booking.reload();
  };
  return {
    quotations,
    booking,
    reload,
    /** Loaded quotations, newest first (empty until loaded or when the role cannot see them). */
    quotationList: quotations.state.status === 'success' ? [...quotations.state.data].sort((a, b) => b.quotationDate.localeCompare(a.quotationDate)) : [],
    bookingDetail: booking.state.status === 'success' ? booking.state.data : undefined,
  };
}

export type Deal = ReturnType<typeof useDeal>;

/** Which popup on the lead page is open for the Sales side of the deal. */
export type DealPanel =
  | { kind: 'quotation' }
  | { kind: 'draft'; quotation: QuotationView }
  | { kind: 'book'; quotation: QuotationView }
  | { kind: 'invoice'; bookingId: string }
  | { kind: 'booking'; panel: BookingPanel };

export interface DealStep {
  title: string;
  detail?: string;
  late?: string;
  button?: string;
  /** Busy while it runs; a step that only opens a popup leaves this out. */
  run?: () => Promise<void>;
  open?: DealPanel;
}

/**
 * The Sales next step of a deal, in the order the work is done: book an accepted quotation, chase a sent one, send a
 * draft, raise a quotation for an interested customer; once booked, the booking's own next step (vehicle, invoice,
 * payment, preparation, handover). Undefined when the role has nothing to do here.
 */
export function dealNextStep(lead: LeadView, deal: Deal, can: (permission: Permission) => boolean, onNotice: (n: Notice) => void): DealStep | undefined {
  const b = deal.bookingDetail;
  if (b) {
    const step = bookingNextStep(b, can);
    if (!step) return undefined;
    return {
      title: step.title,
      detail: step.detail,
      late: step.late,
      button: step.button,
      open: step.panel ? { kind: 'booking', panel: step.panel } : step.href ? { kind: 'invoice', bookingId: b.id } : undefined,
    };
  }
  if (!can('bookings:write') || lead.status === 'lost') return undefined;
  const quotations = deal.quotationList.filter((q) => !q.bookingId);
  const accepted = quotations.find((q) => q.status === 'accepted');
  if (accepted) {
    return { title: 'Book the car', detail: `${accepted.id} · ${accepted.model} ${accepted.variant} · ${rupees(accepted.totalAmount)}`, button: 'Book', open: { kind: 'book', quotation: accepted } };
  }
  const sent = quotations.find((q) => q.status === 'sent');
  if (sent) {
    return {
      title: "Get the customer's answer",
      detail: `${sent.id} sent ${formatShortDate(sent.quotationDate)} · valid until ${formatShortDate(sent.validUntil)}`,
      button: 'Mark accepted',
      run: async () => {
        await setQuotationStatus(sent.id, 'accepted');
        onNotice({ tone: 'success', text: `Quotation ${sent.id} accepted. Book the car next.` });
      },
    };
  }
  const draft = quotations.find((q) => q.status === 'draft');
  if (draft) {
    return {
      title: 'Send the quotation',
      detail: `${draft.id} · ${draft.model} ${draft.variant} · ${rupees(draft.totalAmount)}`,
      button: 'Mark sent',
      run: async () => {
        await setQuotationStatus(draft.id, 'sent');
        onNotice({ tone: 'success', text: `Quotation ${draft.id} marked sent.` });
      },
    };
  }
  if (lead.status === 'interested' || lead.status === 'converted') {
    return { title: 'Send a quotation', detail: lead.modelOfInterest ?? 'On-road price for the customer', button: 'New quotation', open: { kind: 'quotation' } };
  }
  return undefined;
}

/**
 * "View quotation" on the deal page: opens the quotation (a draft opens in a popup here, when the role may edit it).
 * With several, a menu lists them, newest first. Nothing when there are none.
 */
export function ViewQuotation({ deal, setPanel, size = 'sm' }: { deal: Deal; setPanel: (panel: DealPanel | undefined) => void; size?: 'sm' | 'md' }) {
  const { can } = useAuth();
  const router = useRouter();
  const list = deal.quotationList;
  if (list.length === 0) return null;
  const open = (q: QuotationView) =>
    q.status === 'draft' && !q.bookingId && can('bookings:write') ? setPanel({ kind: 'draft', quotation: q }) : router.push(`/sales/quotations/${q.id}`);
  if (list.length === 1) {
    return (
      <Button size={size} variant="secondary" onClick={() => open(list[0])}>
        View quotation
      </Button>
    );
  }
  return (
    <RowMenu
      text="View quotation"
      label="Quotations for this lead"
      items={list.map((q) => ({
        label: `${q.id} · ${q.bookingId ? 'Booked' : QUOTATION_STATUS[q.status].label} · ${rupees(q.totalAmount)}`,
        onSelect: () => open(q),
      }))}
    />
  );
}

/**
 * The Sales part of the deal page: the quotation popups, then (once booked) the booking's account, vehicle and delivery, with
 * their popups. The page's single "Next step" opens the same popups.
 */
export function DealSections({
  lead,
  deal,
  executives,
  panel,
  setPanel,
  next,
  onDone,
}: {
  lead: LeadView;
  deal: Deal;
  executives: SalesExecutive[];
  panel: DealPanel | undefined;
  setPanel: (panel: DealPanel | undefined) => void;
  next?: DealPanel;
  onDone: (notice: Notice) => void;
}) {
  const b = deal.bookingDetail;
  const close = () => setPanel(undefined);
  const done = (notice: Notice) => {
    close();
    onDone(notice);
  };
  return (
    <>
      {panel?.kind === 'quotation' && (
        <NewQuotation
          customerId={lead.customerId}
          lead={{ id: lead.id, label: [lead.fullName, lead.phone].filter(Boolean).join(' · ') }}
          modelOfInterest={lead.modelOfInterest}
          onClose={close}
          onSaved={(q) => done({ tone: 'success', text: `Quotation ${q.id} saved${q.status === 'sent' ? ' and sent' : ' as a draft'}.` })}
        />
      )}
      {panel?.kind === 'draft' && (
        <Modal title={`Draft quotation ${panel.quotation.id}`} description={panel.quotation.customerName} size="lg" onClose={close}>
          <QuotationForm
            quotation={panel.quotation}
            executives={executives}
            onCancel={close}
            onSaved={(q, unsent) => done(unsent ? { tone: 'error', text: `Draft ${q.id} is saved but could not be sent on WhatsApp. Open it to send it another way.` } : { tone: 'success', text: q.status === 'sent' ? `Quotation ${q.id} sent.` : `Draft ${q.id} saved.` })}
          />
        </Modal>
      )}
      {panel?.kind === 'book' && (
        <Modal title={`Book quotation ${panel.quotation.id}`} description={`${panel.quotation.customerName} · ${panel.quotation.model} ${panel.quotation.variant}`} onClose={close}>
          <ConvertForm
            quotation={panel.quotation}
            executives={executives}
            onCancel={close}
            onBooked={() => done({ tone: 'success', text: 'Booked. The booking advance is recorded as its first payment.' })}
          />
        </Modal>
      )}
      {panel?.kind === 'invoice' && (
        <NewInvoice bookingId={panel.bookingId} onClose={close} onSaved={() => done({ tone: 'success', text: 'Invoice issued.' })} />
      )}

      {b && (
        <>
          <Card title={`Booking ${b.reference}`} tag={`${b.model} ${b.variant} · ${b.colour}`} actions={<SeeAll href={`/sales/bookings/${b.id}`} label="Open booking" />}>
            <p className={records.muted}>
              Booked {formatShortDate(b.bookingDate)} · expected delivery {formatShortDate(b.expectedDeliveryDate)}
              {b.invoice ? ` · invoice ${b.invoice.invoiceNumber}` : ''}
            </p>
          </Card>
          <BookingCards booking={b} executives={executives} panel={panel} setPanel={setPanel} next={next} onDone={onDone} />
        </>
      )}
    </>
  );
}

function BookingCards({
  booking,
  executives,
  panel,
  setPanel,
  next,
  onDone,
}: {
  booking: BookingDetail;
  executives: SalesExecutive[];
  panel: DealPanel | undefined;
  setPanel: (panel: DealPanel | undefined) => void;
  next?: DealPanel;
  onDone: (notice: Notice) => void;
}) {
  const props = {
    booking,
    onDone,
    open: panel?.kind === 'booking' ? panel.panel : undefined,
    setOpen: (p: BookingPanel | undefined) => setPanel(p ? { kind: 'booking', panel: p } : undefined),
    next: next?.kind === 'booking' ? next.panel : undefined,
  };
  return (
    <>
      <div className={records.columns}>
        <AccountCard {...props} />
        <VehicleCard {...props} />
      </div>
      <DeliveryCard {...props} executives={executives} />
    </>
  );
}
