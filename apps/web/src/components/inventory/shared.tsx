'use client';

import Link from 'next/link';
import type { StockState, VariantView, VehicleView } from '@erp/shared-types';
import { bodyOf, CarIcon, STOCK_COLOUR } from '@/components/charts/CarIcon';
import { Badge } from '@/components/ui/Badge';
import { Code, IdentityCell } from '@/components/ui/DataTable';
import type { SelectOption } from '@/components/ui/FormField';
import { listVariants } from '@/lib/api/inventory';
import { formatNumber, formatShortDate, plural } from '@/lib/format';
import { STOCK_STATE } from '@/lib/inventory/labels';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import records from '@/components/ui/Records.module.css';
import { Fact } from '@/components/ui/Chips';
import { ColourName } from '@/components/ui/Swatch';
import type { PhoneRow } from '@/components/ui/PhoneList';
import type { SummaryPart } from '@/components/ui/SummaryCard';
import { localToday } from '@/lib/dashboard/date-range';
import { lateText } from '@/lib/dates';

/** Exact rupees: "₹11,45,000". */
export function rupees(amount: number): string {
  return `₹${formatNumber(amount)}`;
}

export function StockBadge({ state }: { state: StockState }) {
  const { label, tone } = STOCK_STATE[state];
  return <Badge tone={tone}>{label}</Badge>;
}

/** How many are free: a plain number, or one amber badge style for low and for none. */
export function StockLevel({ count, low }: { count: number; low: boolean }) {
  if (!low && count > 0) return <>{formatNumber(count)}</>;
  return <Badge tone="warning">{count === 0 ? 'None' : `${formatNumber(count)} · low`}</Badge>;
}

/** "12 days" for vehicles in the yard; ageing stock is highlighted. */
export function AgeText({ days, alertDays = 60 }: { days?: number; alertDays?: number }) {
  if (days === undefined) return <span className={records.muted}>—</span>;
  const text = `${formatNumber(days)} ${days === 1 ? 'day' : 'days'}`;
  return days > alertDays ? <Fact tone="warning">{text}</Fact> : <span>{text}</span>;
}

/** The catalogue, for pickers and filters. */
export function useVariants(enabled = true) {
  return useApiQuery((signal) => listVariants({}, signal), [], { enabled });
}

export function variantOptions(variants: VariantView[], activeOnly = false): SelectOption[] {
  return variants
    .filter((v) => !activeOnly || v.active)
    .map((v) => ({ value: v.id, label: `${v.model} ${v.variant}${v.active ? '' : ' (inactive)'}` }));
}

/** Vehicle link with its model line underneath, for tables. */
export function VehicleCell({ vehicle: v }: { vehicle: VehicleView }) {
  return (
    <IdentityCell
      icon={<CarIcon body={bodyOf(v.model)} state={v.stockState} width={38} />}
      primary={`${v.model} ${v.variant}`}
      href={`/inventory/stock/${v.id}`}
      secondary={
        <>
          <Code>{v.id}</Code> · <ColourName name={v.colour} />
        </>
      }
    />
  );
}

/** A vehicle on a phone: its status, then when it comes or how long it has been in the yard. */
export const VEHICLE_PHONE: PhoneRow<VehicleView> = {
  icon: (v) => <CarIcon body={bodyOf(v.model)} state={v.stockState} width={38} />,
  title: (v) => `${v.model} ${v.variant}`,
  detail: (v) => `${v.colour} · ${v.booking ? v.booking.customerName : v.id}`,
  // The two long names, shortened so that the car's name fits.
  value: (v) =>
    v.stockState === 'awaiting_inspection' ? <Badge tone={STOCK_STATE[v.stockState].tone}>To inspect</Badge> : v.stockState === 'inspection_failed' ? <Badge tone={STOCK_STATE[v.stockState].tone}>Failed</Badge> : <StockBadge state={v.stockState} />,
  note: (v) => {
    if (v.stockState !== 'incoming') return v.ageDays === undefined ? undefined : v.ageDays > 60 ? <span className={records.owed}>{plural(v.ageDays, 'day')} in yard</span> : `${plural(v.ageDays, 'day')} in yard`;
    const late = v.expectedOn && lateText(v.expectedOn);
    if (late) return <span className={records.late}>{late}</span>;
    return v.expectedOn ? `Due ${formatShortDate(v.expectedOn)}` : 'Date not known';
  },
  late: (v) => v.stockState === 'inspection_failed' || (v.stockState === 'incoming' && Boolean(v.expectedOn && v.expectedOn < localToday())),
  href: (v) => `/inventory/stock/${v.id}`,
};

export function stockParts(rows: VehicleView[]): SummaryPart[] {
  const part = (label: string, state: StockState): SummaryPart => ({ label, value: rows.filter((v) => v.stockState === state).length, colour: STOCK_COLOUR[state] });
  return [
    part('Available', 'available'),
    part('Reserved', 'reserved'),
    part('In transit', 'incoming'),
    part('To inspect', 'awaiting_inspection'),
    part('Failed', 'inspection_failed'),
    part('Delivered', 'delivered'),
  ];
}

export function BookingCell({ vehicle: v }: { vehicle: VehicleView }) {
  if (!v.booking) return <span className={records.muted}>—</span>;
  return (
    <div className={records.nameCell}>
      <Link href={`/sales/bookings/${v.booking.id}`} className={records.link}>
        <Code>{v.booking.reference}</Code>
      </Link>
      <span className={records.secondary}>{v.booking.customerName}</span>
    </div>
  );
}

/** "" → undefined, for optional create fields. */
export const optional = (value: string) => value.trim() || undefined;
/** "" → null, which clears an optional field on update. */
export const nullable = (value: string) => value.trim() || null;
export const wholeNumber = (value: string) => (value.trim() ? Number(value.trim()) : undefined);
