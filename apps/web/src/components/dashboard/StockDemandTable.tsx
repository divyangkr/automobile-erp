import type { ModelStock } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { plural } from '@/lib/format';
import styles from './StockDemandTable.module.css';

/** One status per model: both flags together read as a shortage. */
function status(r: ModelStock): { label: string; tone: BadgeTone } {
  if (r.lowStock && r.highDemand) return { label: 'Short of stock', tone: 'danger' };
  if (r.lowStock) return { label: 'Low stock', tone: 'warning' };
  if (r.highDemand) return { label: 'High demand', tone: 'info' };
  return { label: 'Healthy', tone: 'success' };
}

function Status({ row }: { row: ModelStock }) {
  const s = status(row);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const demandSplit = (r: ModelStock) => `${plural(r.activeLeads, 'active lead')} + ${plural(r.openBookings, 'booking')} waiting for a vehicle`;

const COLUMNS: Column<ModelStock>[] = [
  { key: 'model', header: 'Model', render: (r) => <IdentityCell icon={<CarIcon body={bodyOf(r.model)} width={28} />} primary={r.model} /> },
  { key: 'stock', header: 'In stock', align: 'right', render: (r) => <span className={styles.figure}>{r.inStock}</span> },
  { key: 'transit', header: 'In transit', align: 'right', render: (r) => (r.inTransit > 0 ? <span className={styles.figure}>{r.inTransit}</span> : <span className={styles.none}>—</span>) },
  {
    key: 'demand',
    header: 'Demand',
    align: 'right',
    render: (r) => (
      <span className={styles.figure} title={demandSplit(r)}>
        {r.demand}
      </span>
    ),
  },
  { key: 'status', header: 'Status', render: (r) => <Status row={r} /> },
];

const PHONE: PhoneRow<ModelStock> = {
  icon: (r) => <CarIcon body={bodyOf(r.model)} width={38} />,
  title: (r) => r.model,
  detail: (r) => `${r.demand} wanted${r.inTransit > 0 ? ` · ${r.inTransit} in transit` : ''}`,
  value: (r) => `${r.inStock} in stock`,
  note: (r) => <Status row={r} />,
};

export function StockDemandTable({ models }: { models: ModelStock[] }) {
  return <DataTable columns={COLUMNS} phone={PHONE} rows={models} getRowKey={(r) => r.model} caption="Stock and demand by model" compact />;
}
