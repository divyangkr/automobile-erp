'use client';

import type { IsoDate, SalesExecutive, Vehicle } from '@erp/shared-types';
import { Badge } from '@/components/ui/Badge';
import { Code, IdentityCell } from '@/components/ui/DataTable';
import type { SelectOption } from '@/components/ui/FormField';
import { listCustomers, listLeads, listSalesExecutives } from '@/lib/api/crm';
import { listVehicles } from '@/lib/api/inventory';
import { localToday } from '@/lib/dashboard/date-range';
import { lateText } from '@/lib/dates';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from '@/components/ui/Records.module.css';

/** A pending follow-up or test drive's date: how late it is ("9 days late"), "Today", otherwise the date as text. */
export function DueBadge({ date, today = localToday() }: { date: IsoDate; today?: IsoDate }) {
  if (date < today)
    return (
      <span className={styles.due}>
        <Badge tone="danger">{lateText(date, today)}</Badge>
        <span className={styles.secondary}>{formatShortDate(date)}</span>
      </span>
    );
  if (date === today) return <Badge tone="warning">Today</Badge>;
  return <span className={styles.secondary}>{formatShortDate(date)}</span>;
}

/** The same on a phone row: "6 days late" in red, "Today", or the date. */
export function DueText({ date }: { date: IsoDate }) {
  const late = lateText(date);
  if (late) return <span className={styles.late}>{late}</span>;
  return date === localToday() ? <Badge tone="warning">Today</Badge> : <>{formatShortDate(date)}</>;
}

export function contactHref({ leadId, customerId }: { leadId?: string; customerId?: string }): string | undefined {
  return leadId ? `/crm/leads/${leadId}` : customerId ? `/crm/customers/${customerId}` : undefined;
}

/** Link to the lead or customer a follow-up or test drive belongs to. */
export function ContactLink({ leadId, customerId, name, detail }: { leadId?: string; customerId?: string; name: string; detail?: string }) {
  return <IdentityCell primary={name} href={contactHref({ leadId, customerId })} secondary={detail ?? <Code>{leadId ?? customerId}</Code>} />;
}

/** Sales executives for assignment pickers. Empty until loaded (or if loading fails: the fields are optional). */
export function useSalesExecutives(): SalesExecutive[] {
  const { state } = useApiQuery(listSalesExecutives);
  return state.status === 'success' ? state.data : [];
}

/** People who can be given new work (active, Sales). `keep` also lists the record's current person, if any. */
export function executiveOptions(executives: SalesExecutive[], keep?: string): SelectOption[] {
  return executives
    .filter((e) => e.assignable || e.id === keep)
    .map((e) => ({ value: e.id, label: e.assignable ? e.fullName : `${e.fullName} (cannot take new work)` }));
}

/** Everyone who appears on records, for list filters (includes former staff). */
export function staffFilterOptions(executives: SalesExecutive[]): SelectOption[] {
  return executives.map((e) => ({ value: e.id, label: e.fullName }));
}

export function executiveName(executives: SalesExecutive[], id: string | undefined): string {
  if (!id) return 'Unassigned';
  return executives.find((e) => e.id === id)?.fullName ?? id;
}

/** Vehicles that can be taken out for a test drive (in stock), loaded only when `enabled`. */
export function useTestDriveVehicles(enabled: boolean) {
  return useApiQuery(
    async (signal): Promise<Vehicle[]> =>
      (await listVehicles({ state: 'available' }, signal))
        .sort((a, b) => `${a.model} ${a.variant}`.localeCompare(`${b.model} ${b.variant}`)),
    [],
    { enabled },
  );
}

export function vehicleOption(v: Vehicle): SelectOption {
  return { value: v.id, label: `${v.model} ${v.variant} · ${v.colour} (${v.id})` };
}

/**
 * Leads that can still get activity (not converted or lost) and customers, as one picker.
 * Option values are "lead:LEAD-0001" or "customer:CUS-0001"; see parseContact.
 */
export function useContactOptions(enabled: boolean) {
  return useApiQuery(
    async (signal): Promise<SelectOption[]> => {
      const [leads, customers] = await Promise.all([listLeads({}, signal), listCustomers('', signal)]);
      return [
        ...leads
          .filter((l) => l.status !== 'converted' && l.status !== 'lost')
          .sort((a, b) => a.fullName.localeCompare(b.fullName))
          .map((l) => ({ value: `lead:${l.id}`, label: `Lead · ${l.fullName}` })),
        ...customers.map((c) => ({ value: `customer:${c.id}`, label: `Customer · ${c.fullName}` })),
      ];
    },
    [],
    { enabled },
  );
}

export function parseContact(value: string): { leadId?: string; customerId?: string } {
  const [kind, id] = value.split(':');
  if (!id) return {};
  return kind === 'lead' ? { leadId: id } : { customerId: id };
}

/** Form values are strings: "" means "not given". */
export function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** For updates: "" clears the field on the server. */
export function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
