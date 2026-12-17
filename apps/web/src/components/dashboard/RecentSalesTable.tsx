import type { RecentSale } from '@erp/shared-types';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import records from '@/components/ui/Records.module.css';
import { formatDate, formatInr, formatShortDate } from '@/lib/format';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { STATUS } from '@/components/charts/palette';

const COLUMNS: Column<RecentSale>[] = [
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
        <span className={records.secondary}>{r.salesExecutiveName}</span>
      </div>
    ),
  },
  { key: 'date', header: 'Delivered', render: (r) => formatDate(r.deliveredOn) },
  { key: 'amount', header: 'Value', align: 'right', render: (r) => formatInr(r.amount) },
];

const PHONE: PhoneRow<RecentSale> = {
  icon: (r) => <CarIcon body={bodyOf(r.model)} colour={STATUS.good} width={38} />,
  title: (r) => r.customerName,
  detail: (r) => `${r.model} ${r.variant}`,
  value: (r) => formatInr(r.amount),
  note: (r) => formatShortDate(r.deliveredOn),
  href: (r) => `/sales/bookings/${r.bookingId}`,
};

/** Completed sales (delivered bookings), newest first. */
export function RecentSalesTable({ sales }: { sales: RecentSale[] }) {
  return <DataTable columns={COLUMNS} phone={PHONE} rows={sales} getRowKey={(r) => r.bookingId} caption="Recent sales" compact />;
}
