import type { RecentBooking } from '@erp/shared-types';
import { Badge } from '@/components/ui/Badge';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import records from '@/components/ui/Records.module.css';
import { ColourName } from '@/components/ui/Swatch';
import { formatDate, formatInr, formatShortDate } from '@/lib/format';
import { BOOKING_STATUS as STATUS } from '@/lib/sales/labels';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';

const COLUMNS: Column<RecentBooking>[] = [
  {
    key: 'customer',
    header: 'Customer',
    render: (r) => <IdentityCell primary={r.customerName} href={`/sales/bookings/${r.bookingId}`} secondary={<Code>{r.reference}</Code>} />,
  },
  {
    key: 'vehicle',
   
    header: 'Vehicle',
    render: (r) => (
      <div className={records.nameCell}>
        <span>
          {r.model} {r.variant}
        </span>
        <span className={records.secondary}>
          <ColourName name={r.colour} />
        </span>
      </div>
    ),
  },
  { key: 'date', header: 'Booked', render: (r) => formatDate(r.bookingDate) },
  { key: 'status', header: 'Status', render: (r) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge> },
  { key: 'amount', header: 'Advance', align: 'right', render: (r) => formatInr(r.bookingAmount) },
];

const PHONE: PhoneRow<RecentBooking> = {
  icon: (r) => <CarIcon body={bodyOf(r.model)} width={38} />,
  title: (r) => r.customerName,
  detail: (r) => `${r.model} ${r.variant} · ${r.colour}`,
  value: (r) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>,
  note: (r) => formatShortDate(r.bookingDate),
  href: (r) => `/sales/bookings/${r.bookingId}`,
};

export function RecentBookingsTable({ bookings }: { bookings: RecentBooking[] }) {
  return <DataTable columns={COLUMNS} phone={PHONE} rows={bookings} getRowKey={(r) => r.bookingId} caption="Recent bookings" isFaded={(r) => r.status === 'cancelled'} compact />;
}
