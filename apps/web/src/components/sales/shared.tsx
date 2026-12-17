'use client';

import type { BookingView, CatalogueItem, HandoverStatus, JourneyStage, PriceBreakdown, QuotationStatus } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { JourneyTrack } from '@/components/charts/JourneyTrack';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { getCatalogue } from '@/lib/api/sales';
import { formatNumber, formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { HANDOVER_STATUS, PRICE_LINES, QUOTATION_STATUS } from '@/lib/sales/labels';
import records from '@/components/ui/Records.module.css';
import styles from './Sales.module.css';
import type { PhoneRow } from '@/components/ui/PhoneList';

/** A quotation's one status. Once it has become a booking, that is all that matters. */
export function QuotationStatusBadge({ status, booked = false }: { status: QuotationStatus; booked?: boolean }) {
  if (booked) return <Badge tone="success">Booked</Badge>;
  return <Badge tone={QUOTATION_STATUS[status].tone}>{QUOTATION_STATUS[status].label}</Badge>;
}

/** The step that is overdue at each stage of the journey. */
const LATE_STEP: Record<JourneyStage, string> = { booked: 'Allocation', allocated: 'Invoice', invoiced: 'Handover', delivered: '' };

/** A booking's one status in tables, with a short note under it only when a step is late. */
export function BookingStatusCell({ booking: b }: { booking: BookingView }) {
  const late = daysLate(b);
  return (
    <span className={styles.status}>
      <HandoverBadge status={b.status === 'cancelled' ? 'cancelled' : b.status === 'completed' ? 'delivered' : b.handoverStatus} />
      {late > 0 && b.journey && (
        <span className={styles.late}>
          {LATE_STEP[b.journey.stage]} {plural(late, 'day')} late
        </span>
      )}
    </span>
  );
}

/** The booked car, beside the customer's name: red when a step is late, green once delivered, grey if cancelled. */
export function BookingCar({ booking: b }: { booking: BookingView }) {
  const colour = b.status === 'cancelled' ? NEUTRAL : daysLate(b) > 0 ? STATUS.critical : b.status === 'completed' ? STATUS.good : SERIES[0];
  return <CarIcon body={bodyOf(b.model)} colour={colour} width={38} />;
}

/** A booking on a phone: its status, then the late step or the balance. */
export const BOOKING_PHONE: PhoneRow<BookingView> = {
  icon: (b) => <BookingCar booking={b} />,
  title: (b) => b.customerName,
  value: (b) => <HandoverBadge status={b.status === 'cancelled' ? 'cancelled' : b.status === 'completed' ? 'delivered' : b.handoverStatus} />,
  note: (b) => {
    const late = daysLate(b);
    if (late > 0) return <span className={styles.late}>{plural(late, 'day')} late</span>;
    if (b.status !== 'cancelled' && b.outstanding > 0) return `${rupees(b.outstanding)} due`;
    return formatShortDate(b.completedOn ?? b.bookingDate);
  },
  late: (b) => daysLate(b) > 0,
  href: (b) => `/sales/bookings/${b.id}`,
};

function daysLate(b: BookingView): number {
  return b.status === 'cancelled' ? 0 : (b.journey?.daysLate ?? 0);
}

/** One booking's road to delivery, with the next stop flagged when it is overdue. */
export function BookingJourneyCard({ booking: b }: { booking: BookingView }) {
  if (!b.journey) return null;
  const { stage, daysLate } = b.journey;
  const delivered = stage === 'delivered';
  const day = (date?: string) => (date ? formatShortDate(date) : undefined);
  return (
    <Card>
      <JourneyTrack
        label="Delivery progress"
        steps={[
          { label: 'Booked', done: true, note: day(b.bookingDate) },
          { label: 'Vehicle allocated', done: stage !== 'booked', note: day(b.allocatedOn) },
          { label: 'Invoiced', done: Boolean(b.invoicedOn), note: day(b.invoicedOn) ?? (delivered ? 'Not yet' : undefined) },
          { label: 'Delivered', done: delivered, note: day(b.completedOn) ?? `Planned ${formatShortDate(b.delivery?.scheduledOn ?? b.expectedDeliveryDate)}` },
        ]}
        marker={<CarIcon body={bodyOf(b.model)} colour={daysLate > 0 ? STATUS.critical : delivered ? STATUS.good : SERIES[0]} width={44} />}
        late={daysLate > 0 ? `${plural(daysLate, 'day')} late` : undefined}
      />
    </Card>
  );
}

export function HandoverBadge({ status }: { status: HandoverStatus }) {
  return (
    <Badge tone={HANDOVER_STATUS[status].tone}>
      {HANDOVER_STATUS[status].label}
    </Badge>
  );
}

/** A balance in a table: still to come in bold, nothing left in quiet grey. Never red: a balance is not late by itself. */
export function Balance({ amount }: { amount: number }) {
  return <span className={amount > 0 ? records.balance : records.zero}>{rupees(amount)}</span>;
}

/** Exact rupees for prices and balances: "₹13,22,600". (formatInr rounds to lakhs for headline figures.) */
export function rupees(amount: number): string {
  return `${amount < 0 ? '-' : ''}₹${formatNumber(Math.abs(amount))}`;
}

/** The on-road price breakdown. Lines that are zero are left out, except the ex-showroom price. */
export function PriceTable({ price, total, caption = 'Price breakdown' }: { price: PriceBreakdown; total: number; caption?: string }) {
  return (
    <table className={styles.price}>
      <caption className="visually-hidden">{caption}</caption>
      <tbody>
        {PRICE_LINES.filter((line) => line.key === 'exShowroomPrice' || price[line.key] > 0).map((line) => (
          <tr key={line.key}>
            <th scope="row">{line.label}</th>
            <td className={line.deduct ? styles.deduct : undefined}>
              {line.deduct ? '− ' : ''}
              {rupees(price[line.key])}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">On-road total</th>
          <td>{rupees(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/** Models and variants on sale, with prices and availability from Inventory. */
export function useCatalogue(enabled = true) {
  return useApiQuery(getCatalogue, [], { enabled });
}

export function catalogueKey(item: { model: string; variant: string }): string {
  return `${item.model}|${item.variant}`;
}

export function findCatalogueItem(items: CatalogueItem[], key: string): CatalogueItem | undefined {
  return items.find((item) => catalogueKey(item) === key);
}

/** "2 in stock · 1 in transit" with waiting bookings, for pickers and tables. */
export function availabilityText(item: CatalogueItem): string {
  const parts = [`${item.inStock} in stock`];
  if (item.awaitingInspection) parts.push(`${item.awaitingInspection} awaiting inspection`);
  if (item.inTransit) parts.push(`${item.inTransit} in transit`);
  if (item.waitingBookings) parts.push(`${item.waitingBookings} waiting`);
  return parts.join(' · ');
}

/** "2026-12-08" + 15 → "2026-12-23", in calendar days (no time zone involved). */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
