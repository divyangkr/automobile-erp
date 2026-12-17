'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { DateRange, ExpenseCategory, InvoiceView } from '@erp/shared-types';
import { SegmentedBar, type Segment } from '@/components/charts/SegmentedBar';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import { ActionBar } from '@/components/ui/ActionBar';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Avatar, Code, IdentityCell, type Column } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { PeriodSwitch } from '@/components/ui/PeriodSwitch';
import { PhoneList, type PhoneRow } from '@/components/ui/PhoneList';
import { getFinanceSummary, listInvoices } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { presetRange } from '@/lib/dashboard/date-range';
import { EXPENSE_CATEGORY } from '@/lib/finance/labels';
import { getMonthTargets } from '@/lib/api/dashboard';
import { formatMonth } from '@/lib/targets';
import { RevenueTargets } from './RevenueTargets';
import { formatDateRange, formatInr, formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { usePhone } from '@/lib/hooks/usePhone';
import { Balance, InvoiceStatusBadge, rupees } from './shared';
import { DownloadReports } from './DownloadReports';
import { FinanceToDo } from './FinanceToDo';
import { NewInvoice } from './NewInvoice';
import records from '@/components/ui/Records.module.css';
import styles from './Finance.module.css';

const OUTSTANDING_COLUMNS: Column<InvoiceView>[] = [
  {
    key: 'customer',
    header: 'Customer',
    render: (i) => <IdentityCell primary={i.customerName} href={`/finance/invoices/${i.id}`} secondary={<Code>{i.invoiceNumber}</Code>} />,
  },
  { key: 'date', header: 'Invoiced', render: (i) => formatShortDate(i.invoiceDate) },
  { key: 'status', header: 'Status', render: (i) => <InvoiceStatusBadge status={i.status} paymentStatus={i.paymentStatus} /> },
  { key: 'outstanding', header: 'Outstanding', align: 'right', render: (i) => <Balance amount={i.outstanding} /> },
];

const OUTSTANDING_PHONE: PhoneRow<InvoiceView> = {
  icon: (i) => <Avatar name={i.customerName} />,
  title: (i) => i.customerName,
  detail: (i) => `${i.invoiceNumber} · ${formatShortDate(i.invoiceDate)}`,
  value: (i) => rupees(i.outstanding),
  note: (i) => <InvoiceStatusBadge status={i.status} paymentStatus={i.paymentStatus} />,
  href: (i) => `/finance/invoices/${i.id}`,
};

/** Fixed colours per category (colour follows the category, not its rank); the rest share grey as "Other". */
const CATEGORY_COLOURS: Partial<Record<ExpenseCategory, string>> = {
  salaries: SERIES[0],
  rent: SERIES[1],
  marketing: SERIES[2],
  utilities: SERIES[3],
  maintenance: SERIES[4],
};

function expenseSegments(byCategory: { category: ExpenseCategory; amount: number }[]): Segment[] {
  const named = Object.keys(CATEGORY_COLOURS) as ExpenseCategory[];
  const amount = (category: ExpenseCategory) => byCategory.find((c) => c.category === category)?.amount ?? 0;
  const other = byCategory.filter((c) => !named.includes(c.category)).reduce((sum, c) => sum + c.amount, 0);
  return [
    ...named
      .filter((category) => amount(category) > 0)
      .map((category) => ({
        key: category,
        label: EXPENSE_CATEGORY[category],
        value: amount(category),
        colour: CATEGORY_COLOURS[category]!,
        display: formatInr(amount(category)),
        href: `/finance/expenses?category=${category}`,
      })),
    ...(other > 0 ? [{ key: 'other', label: 'Other', value: other, colour: NEUTRAL, display: formatInr(other) }] : []),
  ];
}

/**
 * Finance landing page. The to-do list comes first. Then: accounts receivable by age, and paid expenses by category. Second row: invoiced
 * and collected for the period, with payables and GST collected beside it. Actions float at the bottom.
 */
export function FinanceOverview() {
  const { can } = useAuth();
  const phone = usePhone();
  const [open, setOpen] = useState<'invoice' | 'reports' | 'outstanding'>();
  const [range, setRange] = useState<DateRange>(() => presetRange('this_month'));
  const summary = useApiQuery((signal) => getFinanceSummary(range, signal), [range.from, range.to], { keepData: true });
  const month = useApiQuery((signal) => getMonthTargets(signal));
  const canExpenses = can('expenses:read');
  const period = formatDateRange(range.from, range.to);
  const owed = summary.state.status === 'success' ? summary.state.data.receivables.amount : undefined;
  const periodSwitch = <PeriodSwitch value={range} onChange={setRange} />;

  const receivables = (
    <Card title="Accounts receivable">
      <AsyncContent state={summary.state} onRetry={summary.reload} loadingLabel="Loading receivables…">
        {(s) => (
          <div className={styles.cardBody}>
            <button type="button" className={styles.figure} onClick={() => setOpen('outstanding')}>
              <span className={styles.figureLabel}>Total receivables</span>
              <span className={styles.figureValue}>{formatInr(s.receivables.amount)}</span>
              <span className={styles.figureNote}>{plural(s.receivables.invoices, 'open invoice')}</span>
            </button>
            {s.receivables.amount > 0 ? (
              <SegmentedBar
                label="Outstanding by age"
                size="tall"
                segments={[
                  { key: 'recent', label: '0–15 days', value: s.receivables.ageing.upTo15Days, colour: SERIES[0], display: formatInr(s.receivables.ageing.upTo15Days) },
                  { key: 'month', label: '15–30 days', value: s.receivables.ageing.from16To30Days, colour: STATUS.warning, display: formatInr(s.receivables.ageing.from16To30Days) },
                  { key: 'old', label: '30+ days', value: s.receivables.ageing.over30Days, colour: STATUS.critical, display: formatInr(s.receivables.ageing.over30Days) },
                ]}
              />
            ) : (
              <p className={records.muted}>Nothing outstanding</p>
            )}
          </div>
        )}
      </AsyncContent>
    </Card>
  );

  const expenses = (
    <Card title="Expenses">
      <AsyncContent state={summary.state} onRetry={summary.reload} loadingLabel="Loading expenses…">
        {(s) => (
          <div className={styles.cardBody}>
            <Link href="/finance/expenses?status=paid" className={styles.figure}>
              <span className={styles.figureLabel}>Total expenses</span>
              <span className={styles.figureValue}>{formatInr(s.expenses.amount)}</span>
              <span className={styles.figureNote}>{plural(s.expenses.count, 'paid expense')}</span>
            </Link>
            {s.expenses.byCategory.length === 0 ? (
              <p className={records.muted}>No paid expenses this period</p>
            ) : (
              <SegmentedBar label="Expenses by category" size="tall" segments={expenseSegments(s.expenses.byCategory)} />
            )}
          </div>
        )}
      </AsyncContent>
    </Card>
  );

  const invoiced = (
    <Card title="Invoiced">
      <AsyncContent state={summary.state} onRetry={summary.reload} loadingLabel="Loading figures…">
        {(s) => (
          <div className={styles.cardBody}>
            <div className={`${styles.figures} ${styles.figuresTwo}`}>
              <Link href="/finance/invoices" className={styles.figure}>
                <span className={styles.figureLabel}>Invoiced</span>
                <span className={styles.figureValue}>{formatInr(s.invoiced.totalAmount)}</span>
                <span className={styles.figureNote}>{plural(s.invoiced.count, 'invoice')}</span>
              </Link>
              <Link href="/finance/payments" className={styles.figure}>
                <span className={styles.figureLabel}>Collections</span>
                <span className={styles.figureValue}>{formatInr(s.collected.amount)}</span>
                <span className={styles.figureNote}>{plural(s.collected.count, 'payment')}</span>
              </Link>
            </div>
            {s.invoiced.totalAmount > 0 ? (
              <SegmentedBar
                label="This period's invoices"
                segments={[
                  { key: 'received', label: 'collected', value: s.invoiced.received, colour: SERIES[0], display: formatInr(s.invoiced.received) },
                  {
                    key: 'due',
                    label: 'outstanding',
                    value: s.invoiced.totalAmount - s.invoiced.received,
                    colour: NEUTRAL,
                    display: formatInr(s.invoiced.totalAmount - s.invoiced.received),
                  },
                ]}
              />
            ) : (
              <p className={records.muted}>No invoices this period</p>
            )}
            {s.toInvoice > 0 && can('invoices:write') && (
              <button type="button" className={`${records.link} ${styles.inlineLink}`} onClick={() => setOpen('invoice')}>
                {plural(s.toInvoice, 'booking')} pending invoicing →
              </button>
            )}
          </div>
        )}
      </AsyncContent>
    </Card>
  );

  const payables = (
    <MetricCard
      label="Accounts payable"
      href="/finance/expenses?status=due"
      state={summary.state}
      onRetry={summary.reload}
      value={(s) => formatInr(s.payables.amount)}
      context={(s) => (s.payables.count > 0 ? plural(s.payables.count, 'unpaid bill') : 'No unpaid bills')}
    />
  );

  const gst = (
    <MetricCard
      label="Output GST"
      href="/finance/invoices"
      state={summary.state}
      onRetry={summary.reload}
      value={(s) => formatInr(s.invoiced.gstAmount + s.invoiced.cessAmount)}
      context={(s) => `GST ${formatInr(s.invoiced.gstAmount)} · cess ${formatInr(s.invoiced.cessAmount)}`}
    />
  );

  const revenueTargets = (
    <Card title="Revenue vs target" tag={month.state.status === 'success' ? formatMonth(month.state.data.month) : undefined}>
      <AsyncContent state={month.state} onRetry={month.reload} loadingLabel="Loading targets…">
        {(m) => <RevenueTargets month={m} />}
      </AsyncContent>
    </Card>
  );

  const actions = (
    <ActionBar label="Finance actions">
      <Button variant="secondary" onClick={() => setOpen('reports')}>
        Reports
      </Button>
      <Button variant="secondary" onClick={() => setOpen('outstanding')}>
        {phone || owed === undefined ? 'Outstanding' : `Outstanding · ${formatInr(owed)}`}
      </Button>
      {can('invoices:write') && <Button variant="add" onClick={() => setOpen('invoice')}>New invoice</Button>}
    </ActionBar>
  );

  return (
    <>
      <PageHeader
        inBar
        title="Finance"
        description={phone ? undefined : period}
        period={
          phone ? undefined : (
            <>
              {actions}
              {periodSwitch}
            </>
          )
        }
      />
      {phone && actions}
      <div className={records.stack}>
        <FinanceToDo onChanged={() => (summary.reload(), month.reload())} />
        {phone && periodSwitch}
        <div className={canExpenses ? records.columns : undefined}>
          {receivables}
          {canExpenses && expenses}
        </div>
        <div className={styles.secondRow}>
          {invoiced}
          <div className={styles.smallCards}>
            {canExpenses && payables}
            {gst}
          </div>
        </div>
        {revenueTargets}
      </div>

      {open === 'invoice' && <NewInvoice onClose={() => setOpen(undefined)} />}
      {open === 'reports' && <DownloadReports onClose={() => setOpen(undefined)} />}
      {open === 'outstanding' && <OutstandingSheet sheet={phone} onClose={() => setOpen(undefined)} />}
    </>
  );
}

/** Every active invoice not fully paid, largest first. Loads when opened. */
function OutstandingSheet({ sheet, onClose }: { sheet: boolean; onClose: () => void }) {
  const { state, reload } = useApiQuery(async (signal) => {
    const rows = await listInvoices({ status: 'active' }, signal);
    return rows.filter((i) => i.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);
  });
  return (
    <Modal title="Outstanding invoices" description="Largest first" size="lg" sheet={sheet} onClose={onClose}>
      <AsyncContent
        state={state}
        onRetry={reload}
        loadingLabel="Loading outstanding invoices…"
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState art="done" title="Nothing outstanding">Every active invoice is paid in full.</EmptyState>}
      >
        {(rows) => {
          const unpaid = rows.filter((i) => i.received <= 0).length;
          return (
            <div className={styles.cardBody}>
              <div className={styles.sheetHead}>
                <span className={styles.figure}>
                  <span className={styles.figureValue}>{rupees(rows.reduce((sum, i) => sum + i.outstanding, 0))}</span>
                  <span className={styles.figureNote}>{plural(rows.length, 'invoice')} not fully paid</span>
                </span>
              </div>
              <SegmentedBar
                label="Invoices not fully paid"
                segments={[
                  { key: 'unpaid', label: 'unpaid', value: unpaid, colour: STATUS.warning },
                  { key: 'part', label: 'part paid', value: rows.length - unpaid, colour: SERIES[0] },
                ]}
              />
              <PhoneList phone={OUTSTANDING_PHONE} columns={OUTSTANDING_COLUMNS} rows={rows} shown={rows.length} getRowKey={(i) => i.id} label="Outstanding invoices" />
              <Link href="/finance/invoices?paymentStatus=outstanding" className={records.link}>
                See all invoices →
              </Link>
            </div>
          );
        }}
      </AsyncContent>
    </Modal>
  );
}
