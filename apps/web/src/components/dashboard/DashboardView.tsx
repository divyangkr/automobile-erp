'use client';

import { useState, type ReactNode } from 'react';
import type { DateRange, MonthTargets, StockSummary } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { DayStrip } from '@/components/charts/DayStrip';
import { DeliveryRoad } from '@/components/charts/DeliveryRoad';
import { SERIES } from '@/components/charts/palette';
import { PaceLine } from '@/components/charts/PaceLine';
import { RevenueRing } from '@/components/charts/RevenueRing';
import { StockBlocks } from '@/components/charts/StockBlocks';
import { TargetGauge } from '@/components/charts/TargetGauge';
import { SeeAll } from '@/components/ui/SeeAll';
import { TaskBar, TaskRing } from '@/components/charts/TaskRing';
import { Card } from '@/components/ui/Card';
import { dueTags } from '@/components/ui/CardTag';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { PageHeader } from '@/components/ui/PageHeader';
import { TableCard } from '@/components/ui/TableCard';
import { PeriodSwitch } from '@/components/ui/PeriodSwitch';
import { getActivity, getBookingsSummary, getPendingTasks, getSalesSummary, getStockSummary, getMonthTargets, getTeamSummary } from '@/lib/api/dashboard';
import { listBookings } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday, presetRange } from '@/lib/dashboard/date-range';
import { formatDateRange, formatInr, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { formatMonth, formatShortMonth, paceOf } from '@/lib/targets';
import { PendingTaskList } from './PendingTaskList';
import { RecentBookingsTable } from './RecentBookingsTable';
import { RecentSalesTable } from './RecentSalesTable';
import { StockDemandTable } from './StockDemandTable';
import { TeamToday } from './TeamToday';
import { TargetStrip } from './TargetStrip';
import records from '@/components/ui/Records.module.css';
import styles from './DashboardView.module.css';
import { usePhone } from '@/lib/hooks/usePhone';

/**
 * The dashboard. Every figure comes from /api/dashboard/*; each section is shown only when
 * the signed-in role can read the records behind it, and has its own loading, empty and error states.
 */
const targetOf = (month: MonthTargets, id: string) => month.targets.find((t) => t.id === id);

/** Days of activity shown before "Show all". */
const WEEK = 7;

export function DashboardView() {
  const { can } = useAuth();
  const phone = usePhone();
  const today = localToday();
  const [range, setRange] = useState<DateRange>(() => presetRange('this_month'));
  const [fullActivity, setFullActivity] = useState(false);

  const canSales = can('invoices:read');
  const canBookings = can('bookings:read');
  const canLeads = can('leads:read');
  const canStock = can('vehicles:read');
  const canTeam = can('employees:read');

  // Sections the role cannot see are not requested (enabled: false).
  const rangeDeps = [range.from, range.to];
  const sales = useApiQuery((signal) => getSalesSummary(range, signal), rangeDeps, { enabled: canSales });
  const bookings = useApiQuery((signal) => getBookingsSummary(range, signal), rangeDeps, { enabled: canBookings });
  const stock = useApiQuery((signal) => getStockSummary(signal), [], { enabled: canStock });
  const road = useApiQuery((signal) => listBookings({}, signal), [], { enabled: canBookings });
  const tasks = useApiQuery((signal) => getPendingTasks(signal));
  const month = useApiQuery((signal) => getMonthTargets(signal));
  const team = useApiQuery((signal) => getTeamSummary(signal), [], { enabled: canTeam });

  const activity = useApiQuery((signal) => getActivity(range, signal), rangeDeps, { enabled: canSales || canBookings || canLeads });

  const periodSwitch = <PeriodSwitch value={range} onChange={setRange} />;
  const dueToday = tasks.state.status === 'success' ? tasks.state.data.tasks.filter((t) => t.urgency === 'due_today').length : 0;
  const hasMetrics = canSales || canStock || canLeads;
  const recentTabs = [
    ...(canSales ? [{ key: 'sales' as const, label: 'Sales', count: sales.state.status === 'success' ? sales.state.data.salesCount : undefined }] : []),
    ...(canBookings ? [{ key: 'bookings' as const, label: 'Bookings', count: bookings.state.status === 'success' ? bookings.state.data.bookingsCount : undefined }] : []),
  ];
  const [recent = canSales ? 'sales' : 'bookings', setRecent] = useOpenTab<'sales' | 'bookings'>(recentTabs.length > 0 ? recentTabs : [{ key: 'sales', label: 'Sales' }]);

  // Revenue, pace and targets: the current month from /api/dashboard/targets, whatever the period above.
  const monthTag = month.state.status === 'success' ? formatMonth(month.state.data.month) : undefined;
  const withMonth = (render: (m: MonthTargets) => ReactNode) => (
    <AsyncContent state={month.state} onRetry={month.reload} loadingLabel="Loading this month…">
      {render}
    </AsyncContent>
  );

  const revenueCard = canSales && (
    <Card title="Revenue" tag={monthTag} actions={<SeeAll href="/finance" label="Finance" />}>
      {withMonth((m) => {
        const actual = (id: string) => targetOf(m, id)?.actual ?? 0;
        return (
          m.total && (
            <RevenueRing
              parts={[
                { key: 'sales', label: 'Sales', value: actual('sales-revenue') },
                { key: 'service', label: 'Service (sample)', value: actual('service-revenue') },
                { key: 'financing', label: 'Financing (sample)', value: actual('financing-revenue') },
              ]}
              target={m.total.target}
              status={m.total.status}
              pace={paceOf(m)}
            />
          )
        );
      })}
    </Card>
  );

  const paceCard = canSales && (
    <Card title="Month pace" tag={monthTag}>
      {withMonth((m) => m.total && m.revenueToDate && <PaceLine toDate={m.revenueToDate} target={m.total.target} daysInMonth={m.days} month={formatShortMonth(m.month)} />)}
    </Card>
  );

  const stockCard = canStock && (
    <Card
      title="Stock"
      tag={stock.state.status === 'success' ? plural(stockTotal(stock.state.data), 'vehicle') : undefined}
      actions={<SeeAll href="/inventory" label="Inventory" />}
    >
      <AsyncContent
        state={stock.state}
        onRetry={stock.reload}
        loadingLabel="Loading stock…"
        isEmpty={(d) => stockTotal(d) === 0}
        empty={<EmptyState art="garage" title="No vehicles in inventory yet" />}
      >
        {(d) => (
          <StockBlocks
            groups={[
              { key: 'in_stock', label: 'In stock', count: d.inStock, colour: SERIES[0], href: '/inventory/stock?state=available' },
              { key: 'allotted', label: 'Allotted', count: d.allotted, colour: SERIES[1], href: '/inventory/stock?state=reserved' },
              { key: 'received', label: 'To inspect', count: d.awaitingInspection, colour: SERIES[2], href: '/inventory/stock?state=awaiting_inspection' },
              { key: 'in_transit', label: 'In transit', count: d.inTransit, colour: SERIES[3], href: '/inventory/stock?state=incoming' },
            ]}
          />
        )}
      </AsyncContent>
    </Card>
  );

  const gaugeCard = (title: string, revenueId: string, countId: string, each: string, one: string) => (
    <Card title={title} tag="Sample figures">
      {withMonth((m) => {
        const revenue = targetOf(m, revenueId);
        const count = targetOf(m, countId)?.actual ?? 0;
        return (
          revenue && (
            <div className={styles.gaugeStack}>
              <TargetGauge label={revenue.label} actual={revenue.actual} target={revenue.target} status={revenue.status} pace={paceOf(m)} colour={SERIES[0]} />
              <p className={styles.perJob}>
                <strong>{count > 0 ? formatInr(Math.round(revenue.actual / count)) : '—'}</strong> per {each} · {plural(count, one)}
              </p>
            </div>
          )
        );
      })}
    </Card>
  );
  const serviceCard = canSales && gaugeCard('Service', 'service-revenue', 'service-jobs', 'job card', 'job');
  const financeCard = canSales && gaugeCard('Finance & insurance', 'financing-revenue', 'loans', 'loan', 'loan');

  // The API sends only the targets whose records the role can read.
  const targets = month.state.status === 'success' && month.state.data.targets.length > 0 && <TargetStrip month={month.state.data} />;

  const roadCard = canBookings && (
    <Card title="Delivery pipeline">
      <AsyncContent state={road.state} onRetry={road.reload} loadingLabel="Loading bookings…">
        {(rows) => <DeliveryRoad bookings={rows} today={today} />}
      </AsyncContent>
    </Card>
  );

  // Key figures: revenue and deliveries beside the month's pace, then targets, then stock, service, finance and insurance.
  const metrics = (canSales || canStock || canBookings || targets) && (
    <section aria-label="Key metrics" className={styles.metrics}>
      {(revenueCard || roadCard) && (
        <div className={styles.leftStack}>
          {revenueCard}
          {roadCard}
        </div>
      )}
      {paceCard && <div className={styles.paceCell}>{paceCard}</div>}
      {/* Without the pace chart (e.g. Inventory Manager), stock sits beside the delivery pipeline on the first row. */}
      {!paceCard && stockCard && <div className={styles.stockCell}>{stockCard}</div>}
      {targets && <div className={styles.full}>{targets}</div>}
      {paceCard && stockCard && <div className={styles.stockCell}>{stockCard}</div>}
      {serviceCard}
      {financeCard}
    </section>
  );

  // Daily activity: the last week by default, the whole period on request.
  const activityDays = activity.state.status === 'success' ? activity.state.data.days.filter((d) => d.date <= today).length : 0;
  const canExpand = activityDays > WEEK;
  const happened = (canSales || canBookings || canLeads) && (
    <Card
      title="Daily activity"
      tag={canExpand && !fullActivity ? 'Last 7 days' : undefined}
      actions={
        canExpand && (
          <button type="button" className={records.linkButton} onClick={() => setFullActivity((v) => !v)}>
            {fullActivity ? 'Show last 7 days' : `Show all ${activityDays} days →`}
          </button>
        )
      }
    >
      <AsyncContent state={activity.state} onRetry={activity.reload} loadingLabel="Loading activity…">
        {(d) => (
          <DayStrip data={d} tasks={tasks.state.status === 'success' ? tasks.state.data : undefined} lastDays={fullActivity ? undefined : WEEK} today={today} />
        )}
      </AsyncContent>
    </Card>
  );

  const recentActivity = recentTabs.length > 0 && (
    <TableCard
      title="Recent activity"
      note={recentTabs.length > 1 ? undefined : recentTabs[0]?.label}
      filters={recentTabs.length > 1 && <CardTabs label="Recent activity" tabs={recentTabs} value={recent} onChange={setRecent} />}
    >
      {recent === 'sales' && canSales ? (
        <AsyncContent
          state={sales.state}
          onRetry={sales.reload}
          loadingLabel="Loading sales…"
          isEmpty={(d) => d.recentSales.length === 0}
          empty={<EmptyState art="road" title="No completed sales in this period">Try a longer period.</EmptyState>}
        >
          {(d) => <RecentSalesTable sales={d.recentSales} />}
        </AsyncContent>
      ) : (
        <AsyncContent
          state={bookings.state}
          onRetry={bookings.reload}
          loadingLabel="Loading bookings…"
          isEmpty={(d) => d.recentBookings.length === 0}
          empty={<EmptyState art="papers" title="No bookings in this period">Try a longer period.</EmptyState>}
        >
          {(d) => <RecentBookingsTable bookings={d.recentBookings} />}
        </AsyncContent>
      )}
    </TableCard>
  );

  const stockDemand = canStock && (
    <Card
      title="Stock and demand"
      tag={stock.state.status === 'success' ? plural(stock.state.data.models.length, 'model') : undefined}
      flush
    >
      <AsyncContent
        state={stock.state}
        onRetry={stock.reload}
        loadingLabel="Loading stock…"
        isEmpty={(d) => d.models.length === 0}
        empty={<EmptyState art="garage" title="No vehicles in inventory yet" />}
      >
        {(d) => <StockDemandTable models={d.models} />}
      </AsyncContent>
    </Card>
  );

  const pendingTasks = (
    <div id="pending-tasks">
      <Card
        title="Pending tasks"
        tag={tasks.state.status === 'success' ? [plural(tasks.state.data.total, 'open task'), ...dueTags(tasks.state.data.overdue, dueToday)] : undefined}
        flush
      >
        <AsyncContent
          state={tasks.state}
          onRetry={tasks.reload}
          loadingLabel="Loading tasks…"
          isEmpty={(d) => d.tasks.length === 0}
          empty={<EmptyState art="done" title="No pending tasks">You are all caught up.</EmptyState>}
        >
          {(d) => (
            <>
              <div className={records.chartPad}>
                {phone ? <TaskBar summary={d} /> : <TaskRing summary={d} />}
              </div>
              <PendingTaskList tasks={d.tasks} />
            </>
          )}
        </AsyncContent>
      </Card>
    </div>
  );

  const teamToday = canTeam && (
    <Card title="Workforce" flush>
      <AsyncContent state={team.state} onRetry={team.reload} loadingLabel="Loading the team…">
        {(d) => <TeamToday team={d} />}
      </AsyncContent>
    </Card>
  );

  // Phones: the tasks first, then the figures and the period they are for, then the rest.
  if (phone) {
    return (
      <>
        <PageHeader inBar title="Dashboard" />
        <div className={records.stack}>
          {pendingTasks}
          {(hasMetrics || canBookings) && periodSwitch}
          {metrics}
          {happened}
          {recentActivity}
          {stockDemand}
          {teamToday}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Dashboard" description={formatDateRange(range.from, range.to)} period={periodSwitch} />


      {metrics}


      <div className={styles.columns}>
        <div className={styles.column}>
          {happened}

          {recentActivity}

          {stockDemand}
        </div>

        <div className={styles.column}>
          {pendingTasks}

          {teamToday}
        </div>
      </div>
    </>
  );
}

/** Every vehicle the dealership holds or is waiting for. */
function stockTotal(d: StockSummary): number {
  return d.inStock + d.allotted + d.awaitingInspection + d.inTransit;
}
