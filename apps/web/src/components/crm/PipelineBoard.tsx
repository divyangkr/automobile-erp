'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import type { BookingView, LeadView, QuotationStatus, QuotationView } from '@erp/shared-types';
import { STATUS } from '@/components/charts/palette';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { CardTabs } from '@/components/ui/CardTabs';
import { PageHeader } from '@/components/ui/PageHeader';
import { listLeads } from '@/lib/api/crm';
import { listBookings, listQuotations } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { bookingOfLead, dealStageIndex, leadOfBooking } from '@/lib/crm/deals';
import { QUOTATION_STATUS } from '@/lib/sales/labels';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { executiveName, useSalesExecutives } from './shared';
import styles from './PipelineBoard.module.css';

type BoardTab = 'leads' | 'bookings';
type ColumnKey = 'new' | 'contacted' | 'interested' | 'quotation' | 'booked' | 'allocated' | 'invoiced' | 'delivered';

/**
 * The board's columns. Leads: New to Quotation (not booked yet). Bookings: Booked to Delivered. The colour deepens as
 * the deal moves on (the lead funnel's blues); Delivered is green.
 */
const COLUMNS: { key: ColumnKey; label: string; tab: BoardTab; colour: string }[] = [
  { key: 'new', label: 'New', tab: 'leads', colour: '#a9cdf7' },
  { key: 'contacted', label: 'Contacted', tab: 'leads', colour: '#84b9f3' },
  { key: 'interested', label: 'Interested', tab: 'leads', colour: '#5299e8' },
  { key: 'quotation', label: 'Quotation', tab: 'leads', colour: '#257de0' },
  { key: 'booked', label: 'Booked', tab: 'bookings', colour: '#84b9f3' },
  { key: 'allocated', label: 'Allocated', tab: 'bookings', colour: '#5299e8' },
  { key: 'invoiced', label: 'Invoiced', tab: 'bookings', colour: '#257de0' },
  { key: 'delivered', label: 'Delivered', tab: 'bookings', colour: STATUS.good },
];

/** DEAL_STAGES index to board column. */
const STAGE_COLUMN: ColumnKey[] = ['new', 'contacted', 'interested', 'quotation', 'booked', 'allocated', 'invoiced', 'delivered'];
/** A quotation the customer has: sent or accepted, not yet booked. A draft keeps the lead under Interested. */
const OPEN_QUOTE: QuotationStatus[] = ['sent', 'accepted'];

interface DealCard {
  key: string;
  name: string;
  href: string;
  vehicle: string;
  /** Board column (see COLUMNS). */
  stage: ColumnKey;
  /** Who works on it. */
  ownerId?: string;
  /** "Since 3 Dec" or a booking reference. */
  note: string;
  late?: string;
}

/**
 * Every open deal by stage, from enquiry to handover. A lead and the booking it became are one card; a walk-in
 * booking with no lead is a card of its own. Delivered shows this month's handovers only. Lost leads are left out.
 */
function buildDeals(leads: LeadView[], bookings: BookingView[], quotations: QuotationView[], today: string): DealCard[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  const used = new Set<string>();
  const cards: DealCard[] = [];
  for (const lead of leads.filter((l) => l.status !== 'lost')) {
    const booking = lead.status === 'converted' ? bookingOfLead(lead, leads, bookings) : undefined;
    if (booking) used.add(booking.id);
    if (booking?.status === 'cancelled') continue;
    if (booking?.status === 'completed' && (booking.completedOn ?? '') < monthStart) continue;
    const followUpLate = !booking && lead.nextFollowUpOn && lead.nextFollowUpOn < today ? daysBetween(lead.nextFollowUpOn, today) : 0;
    const late = Math.max(followUpLate, booking?.journey?.daysLate ?? 0);
    // An interested lead with a quotation the customer has (sent or accepted, not yet booked) sits under Quotation.
    // As on the lead page: the lead's own quotations, and the customer's (not another lead's) since the enquiry.
    const quote = !booking
      ? quotations
          .filter(
            (q) =>
              (q.leadId === lead.id || (!q.leadId && lead.customerId !== undefined && q.customerId === lead.customerId && q.quotationDate >= lead.enquiryDate)) &&
              !q.bookingId &&
              OPEN_QUOTE.includes(q.status),
          )
          .sort((a, b) => b.quotationDate.localeCompare(a.quotationDate))[0]
      : undefined;
    cards.push({
      key: lead.id,
      name: lead.fullName,
      href: `/crm/leads/${lead.id}`,
      vehicle: booking ? `${booking.model} ${booking.variant}` : quote ? `${quote.model} ${quote.variant}` : (lead.modelOfInterest ?? 'No vehicle noted'),
      stage: STAGE_COLUMN[dealStageIndex(lead, booking, Boolean(quote))],
      ownerId: booking?.salesExecutiveId ?? lead.assignedToId,
      note: booking ? booking.reference : quote ? `${quote.id} · ${QUOTATION_STATUS[quote.status].label.toLowerCase()}` : `Since ${formatShortDate(lead.enquiryDate)}`,
      late: late > 0 ? `${plural(late, 'day')} late` : undefined,
    });
  }
  // Walk-in bookings: no lead to start from.
  for (const booking of bookings) {
    if (used.has(booking.id) || booking.status === 'cancelled' || leadOfBooking(leads, booking)) continue;
    if (booking.status === 'completed' && (booking.completedOn ?? '') < monthStart) continue;
    const late = booking.journey?.daysLate ?? 0;
    cards.push({
      key: booking.id,
      name: booking.customerName,
      href: `/sales/bookings/${booking.id}`,
      vehicle: `${booking.model} ${booking.variant}`,
      stage: STAGE_COLUMN[dealStageIndex(undefined, booking)],
      ownerId: booking.salesExecutiveId,
      note: booking.reference,
      late: late > 0 ? `${plural(late, 'day')} late` : undefined,
    });
  }
  return cards;
}


/** The tab a column is on; undefined for anything not on the board, so it is never counted. */
const tabOf = (key: ColumnKey): BoardTab | undefined => COLUMNS.find((c) => c.key === key)?.tab;

/** The deal pipelines: one column per stage, split into the lead pipeline and the booking pipeline. */
export function PipelineBoard() {
  const { can } = useAuth();
  const executives = useSalesExecutives();
  const canBookings = can('bookings:read');
  const [tab, setTab] = useState<BoardTab>('leads');
  const { state, reload } = useApiQuery(
    async (signal) => {
      const [leads, bookings, quotations] = await Promise.all([
        listLeads({}, signal),
        canBookings ? listBookings({}, signal) : Promise.resolve([]),
        canBookings ? listQuotations({}, signal) : Promise.resolve([]),
      ]);
      return buildDeals(leads, bookings, quotations, localToday());
    },
    [canBookings],
  );

  return (
    <>
      <PageHeader title="Pipelines" />
      <AsyncContent
        state={state}
        onRetry={reload}
        loadingLabel="Loading deals…"
        isEmpty={(cards) => cards.length === 0}
        empty={<EmptyState art="people" title="No open deals" />}
      >
        {(cards) => (
          <div className={styles.wrap}>
            {canBookings && (
              <CardTabs
                label="Pipeline"
                tabs={[
                  { key: 'leads' as const, label: 'Leads', count: cards.filter((c) => tabOf(c.stage) === 'leads').length },
                  { key: 'bookings' as const, label: 'Bookings', count: cards.filter((c) => tabOf(c.stage) === 'bookings').length },
                ]}
                value={tab}
                onChange={setTab}
              />
            )}
            <div className={styles.board}>
              {COLUMNS.filter((col) => col.tab === (canBookings ? tab : 'leads')).map(({ key, label: stage, colour }) => {
                const column = cards
                  .filter((c) => c.stage === key)
                  .sort((a, b) => Number(Boolean(b.late)) - Number(Boolean(a.late)) || a.name.localeCompare(b.name));
                const late = column.filter((c) => c.late).length;
                return (
                  <section
                    key={stage}
                    className={styles.column}
                    style={{ '--stage': colour } as CSSProperties}
                    aria-label={`${stage}: ${plural(column.length, 'deal')}`}
                  >
                    <header className={styles.columnHead}>
                      <h2>{stage}</h2>
                      <span className={styles.count}>{stage === 'Delivered' ? `${column.length} this month` : column.length}</span>
                      {late > 0 && <span className={styles.columnLate}>{late} late</span>}
                    </header>
                    {column.length === 0 ? (
                      <p className={styles.none}>No deals here</p>
                    ) : (
                      <ul className={styles.cards}>
                        {column.map((c) => (
                          <li key={c.key}>
                            {/* The whole card opens the deal. */}
                            <Link href={c.href} className={`${styles.card} ${c.late ? styles.cardLate : ''}`}>
                              <span className={styles.name}>{c.name}</span>
                              <span className={styles.vehicle} title={c.vehicle}>
                                {c.vehicle}
                              </span>
                              <span className={styles.meta}>
                                {c.late ? <span className={styles.late}>{c.late}</span> : <span>{c.note}</span>}
                                {c.ownerId && <span className={styles.owner}>{executiveName(executives, c.ownerId)}</span>}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </AsyncContent>
    </>
  );
}
