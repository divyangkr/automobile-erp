'use client';

import type { ExpenditureGroup, FinanceForecast, InflowSource, PlannedExpense } from '@erp/shared-types';
import { BarList } from '@/components/charts/BarList';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { PageHeader } from '@/components/ui/PageHeader';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { useAuth } from '@/lib/auth/AuthProvider';
import { getFinanceForecast } from '@/lib/api/finance';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { formatMonth } from '@/lib/targets';
import { formatInr, formatShortDate } from '@/lib/format';
import { rupees } from './shared';
import records from '@/components/ui/Records.module.css';
import styles from './Finance.module.css';

/** Fixed colour per group (colour follows the group, not its size). */
const GROUP_COLOURS: Record<ExpenditureGroup, string> = {
  vehicles: SERIES[0],
  salaries: SERIES[1],
  rent: SERIES[2],
  gst: SERIES[3],
  running: SERIES[4],
};
const GROUP_LABEL: Record<ExpenditureGroup, string> = {
  vehicles: 'Vehicle purchases (OEM)',
  salaries: 'Payroll',
  rent: 'Rent',
  gst: 'GST payable',
  running: 'Operating expenses',
};
const INFLOW: Record<InflowSource, { label: string; colour: string }> = {
  deliveries: { label: 'Vehicle sales receipts', colour: SERIES[2] },
  receivables: { label: 'Receivables collection', colour: SERIES[0] },
  advances: { label: 'Booking advances', colour: NEUTRAL },
};

function coverage(item: PlannedExpense): { label: string; tone: BadgeTone } {
  if (item.covered >= item.amount) return { label: 'Funded', tone: 'success' };
  if (item.covered > 0) return { label: `Partly funded · gap ${formatInr(item.amount - item.covered)}`, tone: 'warning' };
  return { label: 'Unfunded', tone: 'danger' };
}

const CoverageBadge = ({ item }: { item: PlannedExpense }) => {
  const { label, tone } = coverage(item);
  return <Badge tone={tone}>{label}</Badge>;
};

const COLUMNS: Column<PlannedExpense>[] = [
  { key: 'item', header: 'Line item', render: (e) => <IdentityCell primary={e.label} secondary={GROUP_LABEL[e.group]} /> },
  { key: 'due', header: 'Due', render: (e) => formatShortDate(e.dueOn) },
  { key: 'amount', header: 'Amount', align: 'right', render: (e) => rupees(e.amount) },
  { key: 'covered', header: 'Funded', align: 'right', render: (e) => rupees(e.covered) },
  { key: 'status', header: 'Status', render: (e) => <CoverageBadge item={e} /> },
];

const PHONE: PhoneRow<PlannedExpense> = {
  title: (e) => e.label,
  detail: (e) => `${GROUP_LABEL[e.group]} · due ${formatShortDate(e.dueOn)}`,
  value: (e) => rupees(e.amount),
  note: (e) => <CoverageBadge item={e} />,
};

/**
 * Finance forecast for next month: working capital position (reserve against requirement), expected expenditure and
 * whether the reserve covers it, and the cash flow forecast. Worked out by the API from what is owed, ordered and booked,
 * and average running costs; only the reserve is a fixed sample figure.
 */
export function ForecastView() {
  const { can } = useAuth();
  const allowed = can('invoices:read') && can('expenses:read');
  const { state, reload } = useApiQuery((signal) => getFinanceForecast(signal), [], { enabled: allowed });
  if (!allowed) {
    return (
      <Alert tone="error" title="Not allowed">
        Your role cannot view the financial forecast.
      </Alert>
    );
  }
  return (
    <>
      <PageHeader tabbed title="Forecast" description={state.status === 'success' ? `${formatMonth(state.data.month)} · current orders and bookings` : undefined} />
      <AsyncContent state={state} onRetry={reload} loadingLabel="Loading the forecast…">
        {(forecast) => <Forecast forecast={forecast} />}
      </AsyncContent>
    </>
  );
}

function Forecast({ forecast: f }: { forecast: FinanceForecast }) {
  const short = f.gap > 0;
  const groups = (Object.keys(GROUP_LABEL) as ExpenditureGroup[])
    .map((key) => ({ key, amount: f.expenses.filter((e) => e.group === key).reduce((sum, e) => sum + e.amount, 0) }))
    .filter((g) => g.amount > 0);

  return (
    <div className={records.stack}>
      <div className={records.columns}>
        <Card title="Working capital position" actions={<Badge tone={short ? 'danger' : 'success'}>{short ? 'Funding gap' : 'Fully funded'}</Badge>}>
          <div className={styles.cardBody}>
            <div className={`${styles.figures} ${styles.figuresTwo}`}>
              <div className={styles.figure}>
                <span className={styles.figureLabel}>Working capital reserve</span>
                <span className={styles.figureValue}>{formatInr(f.reserve)}</span>
                <span className={styles.figureNote}>Sample figure</span>
              </div>
              <div className={styles.figure}>
                <span className={styles.figureLabel}>Projected requirement</span>
                <span className={styles.figureValue}>{formatInr(f.requirement)}</span>
                <span className={styles.figureNote}>{formatMonth(f.month)}</span>
              </div>
            </div>
            <SegmentedBar
              label="Funding position"
              segments={[
                { key: 'covered', label: 'funded from reserve', value: f.requirement - f.gap, colour: SERIES[0], display: formatInr(f.requirement - f.gap) },
                { key: 'funding', label: 'funding gap', value: f.gap, colour: STATUS.critical, display: formatInr(f.gap) },
              ]}
            />
            <p className={short ? styles.shortfall : records.muted}>
              {short
                ? `The reserve funds ${f.coveredPercent}% of the projected requirement. Funding gap: ${formatInr(f.gap)}.`
                : 'The reserve fully funds the projected requirement.'}
            </p>
          </div>
        </Card>

        <Card title="Cash flow forecast">
          <div className={styles.cardBody}>
            <div className={styles.figures}>
              <div className={styles.figure}>
                <span className={styles.figureLabel}>Cash inflows</span>
                <span className={styles.figureValue}>{formatInr(f.inflowTotal)}</span>
              </div>
              <div className={styles.figure}>
                <span className={styles.figureLabel}>Cash outflows</span>
                <span className={styles.figureValue}>{formatInr(f.requirement)}</span>
              </div>
              <div className={styles.figure}>
                <span className={styles.figureLabel}>Net cash flow</span>
                <span className={`${styles.figureValue} ${f.net < 0 ? styles.negative : ''}`}>{formatInr(f.net)}</span>
              </div>
            </div>
            <BarList
              label="Projected cash inflows and outflows"
              rows={[
                { key: 'in', label: 'Cash inflows', value: f.inflowTotal, display: formatInr(f.inflowTotal), colour: SERIES[2] },
                { key: 'out', label: 'Cash outflows', value: f.requirement, display: formatInr(f.requirement), colour: SERIES[1] },
              ]}
            />
            <SegmentedBar
              label="Cash inflows by source"
              segments={f.inflows.map((i) => ({ key: i.source, label: INFLOW[i.source].label, value: i.amount, colour: INFLOW[i.source].colour, display: formatInr(i.amount) }))}
            />
          </div>
        </Card>
      </div>

      <Card title="Projected expenditure" tag={formatInr(f.requirement)}>
        <div className={styles.cardBody}>
          <SegmentedBar
            label="Projected expenditure by type"
            size="tall"
            segments={groups.map((g) => ({ key: g.key, label: GROUP_LABEL[g.key], value: g.amount, colour: GROUP_COLOURS[g.key], display: formatInr(g.amount) }))}
          />
          <details className={styles.dropdown}>
            <summary>
              Line items <span className={records.muted}>({f.expenses.length})</span>
            </summary>
            <DataTable columns={COLUMNS} phone={PHONE} rows={f.expenses} getRowKey={(e) => e.key} caption="Projected expenditure, in due-date order" compact />
          </details>
        </div>
      </Card>
    </div>
  );
}
