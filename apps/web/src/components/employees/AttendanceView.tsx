'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { AttendanceStatus, AttendanceSummary, AttendanceView as Record_, DateRange, EmployeeView } from '@erp/shared-types';
import { PeriodSwitch } from '@/components/ui/PeriodSwitch';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { SERIES, STATUS } from '@/components/charts/palette';
import { Card } from '@/components/ui/Card';
import { CardTabs } from '@/components/ui/CardTabs';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { PageHeader } from '@/components/ui/PageHeader';
import { TableCard } from '@/components/ui/TableCard';
import { errorMessage } from '@/lib/api/client';
import { getAttendanceSummary, listAttendance, listEmployees, saveAttendanceRegister } from '@/lib/api/employees';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday, presetRange } from '@/lib/dashboard/date-range';
import { ATTENDANCE_STATUS } from '@/lib/employees/labels';
import { formatDate, formatDateRange, formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { labelOptions } from '@/lib/sales/labels';
import { AttendanceBadge, employeeHref } from './shared';
import form from '@/components/ui/FormField.module.css';
import records from '@/components/ui/Records.module.css';
import styles from './Employees.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { withShares } from '@/components/ui/SummaryCard';
import { usePhone } from '@/lib/hooks/usePhone';
import { dayLabel } from '@/lib/dates';

/** Attendance: the daily register, a summary for a period, and the records with filters. */
export function AttendanceView() {
  const { can } = useAuth();
  const [range, setRange] = useState<DateRange>(() => presetRange('this_month'));
  // A link from an employee's page (?employeeId=) asks for their records.
  const [shown, setShown] = useState<'summary' | 'records'>(useSearchParams().get('employeeId') ? 'records' : 'summary');
  const tabs = (
    <CardTabs
      label="Show"
      tabs={[
        { key: 'summary', label: 'Summary for the period' },
        { key: 'records', label: 'Day by day' },
      ]}
      value={shown}
      onChange={setShown}
    />
  );
  const phone = usePhone();
  const periodSwitch = <PeriodSwitch value={range} onChange={setRange} />;
  return (
    <>
      {/* Phones: the register first, and the period beside the figures it changes. */}
      <PageHeader tabbed title="Attendance" description={phone ? undefined : formatDateRange(range.from, range.to)} period={phone ? undefined : periodSwitch} />
      <div className={records.stack}>
        {can('employees:write') && <DailyRegister />}
        {phone && periodSwitch}
        {shown === 'summary' ? <Summary range={range} tabs={tabs} /> : <Records tabs={tabs} />}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- register

type Entry = { status: AttendanceStatus | ''; notes: string };

function DailyRegister() {
  const [date, setDate] = useState(localToday());
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string }>();
  const data = useApiQuery(
    async (signal) => {
      const [employees, marked] = await Promise.all([listEmployees({ status: 'active' }, signal), listAttendance({ date }, signal)]);
      return { employees: employees.filter((e) => e.joinedOn <= date), marked };
    },
    [date],
  );

  return (
    <Card
      title="Daily register"
      flush
      actions={
        <input
          type="date"
          aria-label="Date"
          className={`${form.control} ${styles.registerDate}`}
          value={date}
          max={localToday()}
          onChange={(e) => (setNotice(undefined), setDate(e.target.value || localToday()))}
        />
      }
    >
      {notice && (
        <div className={records.panel}>
          <Alert tone={notice.tone}>{notice.text}</Alert>
        </div>
      )}
      <AsyncContent
        state={data.state}
        onRetry={data.reload}
        loadingLabel="Loading the register…"
        isEmpty={(d) => d.employees.length === 0}
        empty={<EmptyState art="calendar" title="No active employees on this date" />}
      >
        {(d) => (
          <RegisterTable
            key={`${date}:${d.marked.map((m) => m.id + m.status).join()}`}
            date={date}
            employees={d.employees}
            marked={d.marked}
            onSaved={(text) => (setNotice({ tone: 'success', text }), data.reload())}
            onError={(text) => setNotice({ tone: 'error', text })}
          />
        )}
      </AsyncContent>
    </Card>
  );
}

function RegisterTable({
  date,
  employees,
  marked,
  onSaved,
  onError,
}: {
  date: string;
  employees: EmployeeView[];
  marked: Record_[];
  onSaved: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(
      employees.map((e) => {
        const record = marked.find((m) => m.employeeId === e.id);
        return [e.id, { status: record?.status ?? '', notes: record?.notes ?? '' }];
      }),
    ),
  );
  const [saving, setSaving] = useState(false);
  const set = (id: string, change: Partial<Entry>) => setEntries((current) => ({ ...current, [id]: { ...current[id]!, ...change } }));
  const unmarked = employees.filter((e) => !entries[e.id]?.status).length;

  const save = async () => {
    const list = employees
      .filter((e) => entries[e.id]?.status)
      .map((e) => ({ employeeId: e.id, status: entries[e.id]!.status as AttendanceStatus, notes: entries[e.id]!.notes.trim() || undefined }));
    if (list.length === 0) return onError('Mark at least one employee before saving.');
    setSaving(true);
    try {
      await saveAttendanceRegister({ date, entries: list });
      onSaved(`Attendance for ${formatDate(date)} saved: ${list.length} ${list.length === 1 ? 'employee' : 'employees'}.`);
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const marks = (e: EmployeeView) => (
    <div className={styles.marks} role="radiogroup" aria-label={`Attendance for ${e.fullName}`}>
      {(Object.keys(ATTENDANCE_STATUS) as AttendanceStatus[]).map((s) => (
        <label key={s} className={styles.mark} data-status={s}>
          <input
            type="radio"
            className="visually-hidden"
            name={`attendance-${e.id}`}
            checked={entries[e.id]?.status === s}
            onChange={() => set(e.id, { status: s })}
            // A second tap takes the mark off again.
            onClick={() => entries[e.id]?.status === s && set(e.id, { status: '' })}
          />
          {ATTENDANCE_STATUS[s].label}
        </label>
      ))}
    </div>
  );
  const note = (e: EmployeeView) => (
    <input
      className={`${form.control} ${styles.registerNote}`}
      placeholder="Note"
      aria-label={`Notes for ${e.fullName}`}
      maxLength={200}
      value={entries[e.id]?.notes ?? ''}
      onChange={(event) => set(e.id, { notes: event.target.value })}
    />
  );

  const phone: PhoneRow<EmployeeView> = {
    icon: (e) => <Avatar name={e.fullName} />,
    title: (e) => e.fullName,
    detail: (e) => e.departmentName,
    value: note,
    controls: marks,
  };

  const columns: Column<EmployeeView>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (e) => (
        <IdentityCell
          icon={<Avatar name={e.fullName} />}
          primary={e.fullName}
          href={employeeHref(e.id)}
          secondary={e.departmentName}
        />
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: marks,
    },
    {
      key: 'notes',
      header: 'Notes',
      render: note,
    },
  ];

  return (
    <>
      <DataTable compact columns={columns} phone={phone} rows={employees} getRowKey={(e) => e.id} caption={`Attendance register for ${date}`} />
      <div className={styles.registerActions}>
        <span className={records.muted}>{unmarked > 0 ? `${unmarked} not marked` : 'Everyone marked'}</span>
        <Button
          variant="secondary"
          disabled={unmarked === 0 || saving}
          onClick={() =>
            setEntries((current) =>
              Object.fromEntries(Object.entries(current).map(([id, entry]) => [id, entry.status ? entry : { ...entry, status: 'present' }])),
            )
          }
        >
          Mark the rest present
        </Button>
        <Button loading={saving} onClick={() => void save()}>
          Save register
        </Button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- summary

const SUMMARY_COLUMNS: Column<AttendanceSummary['employees'][number]>[] = [
  {
    key: 'employee',
    header: 'Employee',
    render: (r) => (
      <IdentityCell
        icon={<Avatar name={r.employeeName} />}
        primary={r.employeeName}
        href={employeeHref(r.employeeId)}
        secondary={`${r.departmentName}${r.status === 'inactive' ? ' · inactive' : ''}`}
      />
    ),
  },
  { key: 'present', header: 'Present', align: 'right', render: (r) => <span className={styles.counts}>{r.present}</span> },
  { key: 'absent', header: 'Absent', align: 'right', render: (r) => <span className={styles.counts}>{r.absent}</span> },
  { key: 'leave', header: 'Leave', align: 'right', render: (r) => <span className={styles.counts}>{r.leave}</span> },
];

const SUMMARY_PHONE: PhoneRow<AttendanceSummary['employees'][number]> = {
  icon: (r) => <Avatar name={r.employeeName} />,
  title: (r) => r.employeeName,
  detail: (r) => `${r.departmentName}${r.status === 'inactive' ? ' · inactive' : ''}`,
  value: (r) => `${r.present} present`,
  note: (r) => {
    const away = [r.absent > 0 && <span key="absent" className={records.owed}>{r.absent} absent</span>, r.leave > 0 && <span key="leave">{r.leave} leave</span>].filter(Boolean);
    return away.length === 2 ? <>{away[0]} · {away[1]}</> : away[0];
  },
  href: (r) => employeeHref(r.employeeId),
};

/** Phones: the share of marked days on which people were present. */
function attendanceFigure(totals: AttendanceSummary['totals'], aside: string) {
  const parts = withShares(PARTS(totals)).map((p) => ({ ...p, label: p.label[0].toUpperCase() + p.label.slice(1) }));
  return { figure: totals.present + totals.leave + totals.absent > 0 ? parts[0].display : 'None marked', unit: totals.present > 0 ? 'present' : undefined, aside, parts };
}

function markParts(rows: Record_[]) {
  const count = (status: AttendanceStatus) => rows.filter((a) => a.status === status).length;
  return [
    { label: 'Present', value: count('present'), colour: STATUS.good },
    { label: 'Leave', value: count('leave'), colour: SERIES[0] },
    { label: 'Absent', value: count('absent'), colour: SERIES[1] },
  ];
}

const PARTS = (t: AttendanceSummary['totals']) => [
  { key: 'present', label: 'present', value: t.present, colour: STATUS.good },
  { key: 'leave', label: 'on leave', value: t.leave, colour: SERIES[0] },
  { key: 'absent', label: 'absent', value: t.absent, colour: SERIES[1] },
];

function Summary({ range, tabs }: { range: DateRange; tabs: ReactNode }) {
  const phone = usePhone();
  const summary = useApiQuery((signal) => getAttendanceSummary(range, signal), [range.from, range.to]);
  return (
    <TableCard
      title="Attendance"
      count={summary.state.status === 'success' ? summary.state.data.employees.length : undefined}
      one="employee"
      summary={summary.state.status === 'success' ? attendanceFigure(summary.state.data.totals, formatDateRange(range.from, range.to)) : {}}
      filters={tabs}
    >
      <AsyncContent
        state={summary.state}
        onRetry={summary.reload}
        loadingLabel="Loading the summary…"
        isEmpty={(s) => s.employees.length === 0}
        empty={<EmptyState art="calendar" title="No employees to summarise" />}
      >
        {(s) => (
          <>
            {!phone && (
              <div className={records.chartPad}>
                <SegmentedBar
                  label="Attendance"
                  segments={PARTS(s.totals)}
                />
              </div>
            )}
            <DataTable compact columns={SUMMARY_COLUMNS} phone={SUMMARY_PHONE} rows={s.employees} getRowKey={(r) => r.employeeId} caption="Attendance summary" isFaded={(r) => r.status === 'inactive'} limit={10} />
          </>
        )}
      </AsyncContent>
    </TableCard>
  );
}

// ---------------------------------------------------------------- records

const RECORD_COLUMNS: Column<Record_>[] = [
  {
    key: 'employee',
    header: 'Employee',
    render: (a) => (
      <IdentityCell
        icon={<Avatar name={a.employeeName} />}
        primary={a.employeeName}
        href={employeeHref(a.employeeId)}
        secondary={
          <>
            <Code>{a.employeeId}</Code> · {a.departmentName}
          </>
        }
      />
    ),
  },
  { key: 'date', header: 'Date', render: (a) => formatShortDate(a.date) },
  { key: 'status', header: 'Status', render: (a) => <AttendanceBadge status={a.status} /> },
  { key: 'notes', header: 'Notes', render: (a) => a.notes ?? <span className={records.muted}>—</span> },
];

const RECORD_PHONE: PhoneRow<Record_> = {
  icon: (a) => <Avatar name={a.employeeName} />,
  title: (a) => a.employeeName,
  detail: (a) => [a.departmentName, a.notes].filter(Boolean).join(' · '),
  value: (a) => <AttendanceBadge status={a.status} />,
  group: (a) => dayLabel(a.date),
  groupNote: (rows) => `${rows.filter((a) => a.status === 'present').length} of ${rows.length} present`,
};

function Records({ tabs }: { tabs: ReactNode }) {
  const params = useSearchParams();
  const [employeeId, setEmployeeId] = useState(params.get('employeeId') ?? '');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const employees = useApiQuery((signal) => listEmployees({}, signal));
  const query = useApiQuery(
    (signal) =>
      listAttendance(
        { employeeId: employeeId || undefined, status: (status as AttendanceStatus) || undefined, from: from || undefined, to: to || undefined },
        signal,
      ),
    [employeeId, status, from, to],
  );
  const filtered = Boolean(employeeId || status || from || to);
  const clear = () => {
    setEmployeeId('');
    setStatus('');
    setFrom('');
    setTo('');
  };

  return (
    <TableCard
      title="Attendance"
      count={query.state.status === 'success' ? query.state.data.length : undefined}
      summary={{ unit: 'days marked', parts: query.state.status === 'success' ? markParts(query.state.data) : undefined }}
      filters={
        <>
          {tabs}
          <FilterBar active={filtered} onClear={clear} what="attendance">
            <ComboField
              label="Employee"
              placeholder="All employees"
              options={employees.state.status === 'success' ? employees.state.data.map((e) => ({ value: e.id, label: `${e.fullName} (${e.id})` })) : []}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            />
            <ComboField label="Status" placeholder="Any status" options={labelOptions(ATTENDANCE_STATUS)} value={status} onChange={(e) => setStatus(e.target.value)} />
            <TextField label="From" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            <TextField label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </FilterBar>
        </>
      }
    >
      <AsyncContent
        state={query.state}
        onRetry={query.reload}
        loadingLabel="Loading attendance…"
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'calendar'} title={filtered ? 'No attendance matches these filters' : 'No attendance recorded yet'} />}
      >
        {(rows) => <DataTable columns={RECORD_COLUMNS} phone={RECORD_PHONE} rows={rows} getRowKey={(a) => a.id} caption="Attendance records" limit={15} />}
      </AsyncContent>
    </TableCard>
  );
}
