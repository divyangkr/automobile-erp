import Link from 'next/link';
import type { BookingView, Payment, QuotationView } from '@erp/shared-types';
import { localToday } from '@/lib/dashboard/date-range';
import { rupees } from '@/components/sales/shared';
import { PAYMENT_MODE, PAYMENT_PURPOSE } from '@/lib/sales/labels';
import type { StoryEvent } from './Activity';
import styles from '@/components/ui/Records.module.css';

/**
 * The Sales part of a lead's or customer's history: quotations given, accepted or rejected; then each booking — booked,
 * payments, car allocated, invoiced, delivered or cancelled. Ranks order the steps within one day (higher is later).
 *
 * Quotations have no stored "accepted on" or "rejected on" date: the day of their last change is used, which is that
 * day because accepted and rejected quotations cannot be edited afterwards (a booked one uses its booking date).
 */
export function dealEvents(quotations: QuotationView[], bookings: (BookingView & { payments?: Payment[] })[]): StoryEvent[] {
  const bookedOn = new Map(bookings.map((b) => [b.id, b.bookingDate]));
  const quoteLink = (q: QuotationView) => (
    <Link href={`/sales/quotations/${q.id}`} className={styles.link}>
      {q.model} {q.variant}
    </Link>
  );
  const fromQuotations = quotations
    .filter((q) => q.status !== 'draft')
    .flatMap((q): StoryEvent[] => {
      const given: StoryEvent = { key: `${q.id}-sent`, date: q.quotationDate, title: <>Quotation sent: {quoteLink(q)}</>, detail: `${q.id} · ${rupees(q.totalAmount)}`, rank: 1.5 };
      const answeredOn = (q.bookingId && bookedOn.get(q.bookingId)) || localToday(new Date(q.updatedAt));
      if (q.status === 'accepted') return [given, { key: `${q.id}-accepted`, date: answeredOn, title: <>Quotation accepted: {quoteLink(q)}</>, detail: q.id, rank: 2.5 }];
      if (q.status === 'rejected') return [given, { key: `${q.id}-rejected`, date: answeredOn, title: <>Quotation rejected: {quoteLink(q)}</>, detail: q.id, rank: 2.5 }];
      return [given];
    });

  const fromBookings = bookings.flatMap((b) => {
    const bookingLink = (
      <Link href={`/sales/bookings/${b.id}`} className={styles.link}>
        {b.model} {b.variant}
      </Link>
    );
    const event = (what: string, date: string | undefined, rank: number, detail: string = b.reference): StoryEvent[] =>
      date ? [{ key: `${b.id}-${what}`, date, title: <>{what}: {bookingLink}</>, detail, rank }] : [];
    return [
      ...event('Booked', b.bookingDate, 3),
      ...(b.payments ?? []).map(
        (p): StoryEvent => ({
          key: p.id,
          date: p.receivedOn,
          title: `${PAYMENT_PURPOSE[p.purpose ?? 'payment']} received: ${rupees(p.amount)}`,
          detail: [b.reference, PAYMENT_MODE[p.mode], p.reference].filter(Boolean).join(' · '),
          rank: 3.2,
        }),
      ),
      ...event('Car allocated', b.allocatedOn, 3.4, [b.reference, b.vehicleLabel].filter(Boolean).join(' · ')),
      ...event('Invoiced', b.invoicedOn, 3.6),
      ...event('Delivered', b.completedOn, 4),
      ...event('Booking cancelled', b.cancelledOn, 4, [b.reference, b.cancellationReason].filter(Boolean).join(' · ')),
    ];
  });

  return [...fromQuotations, ...fromBookings];
}
