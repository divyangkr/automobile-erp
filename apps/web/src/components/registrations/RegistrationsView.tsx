'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { RegistrationStage, RegistrationView } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ComboField } from '@/components/ui/ComboField';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { FilterBar } from '@/components/ui/FilterBar';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listRegistrations } from '@/lib/api/registrations';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatShortDate, plural } from '@/lib/format';
import { NEUTRAL, SERIES, STATUS } from '@/components/charts/palette';
import type { PhoneRow } from '@/components/ui/PhoneList';
import type { Summary } from '@/components/ui/SummaryCard';
import { ColourName } from '@/components/ui/Swatch';
import sales from '@/components/sales/Sales.module.css';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { FEE_STATUS, formatPlate, REGISTRATION_STAGE, waitingFor } from '@/lib/registrations/labels';
import { NewRegistration } from './NewRegistration';
import records from '@/components/ui/Records.module.css';

const STUCK = 'stuck';
const STAGE_OPTIONS = [
  { value: STUCK, label: 'Stuck (no progress)' },
  ...(Object.keys(REGISTRATION_STAGE) as RegistrationStage[]).map((value) => ({ value: value as string, label: REGISTRATION_STAGE[value].label })),
];

export function StageBadge({ reg }: { reg: Pick<RegistrationView, 'stage' | 'openObjections'> }) {
  const { label, tone } = REGISTRATION_STAGE[reg.stage];
  return (
    <>
      <Badge tone={tone}>{label}</Badge>
      {reg.openObjections > 0 && (
        <>
          {' '}
          <Badge tone="danger">{plural(reg.openObjections, 'objection')}</Badge>
        </>
      )}
    </>
  );
}

/** The car beside the customer, as on bookings: red when stuck or with an open objection, green once the RC is in, grey while preparing. */
export function RegistrationCar({ reg: r, width = 38 }: { reg: Pick<RegistrationView, 'stage' | 'openObjections' | 'stuck' | 'model'>; width?: number }) {
  const colour = r.openObjections > 0 || r.stuck ? STATUS.critical : r.stage === 'rc_received' ? STATUS.good : r.stage === 'preparing' ? NEUTRAL : SERIES[0];
  return <CarIcon body={bodyOf(r.model)} colour={colour} width={width} />;
}

/** "Needs 6 documents", and in red "Stuck 9 days" once nothing has moved for too long (alone when `short`). */
function Waiting({ reg: r, short = false }: { reg: RegistrationView; short?: boolean }) {
  const what = waitingFor(r);
  if (!what) return null;
  return (
    <>
      {r.stuck && <span className={sales.late}>Stuck {plural(r.daysWaiting, 'day')}</span>}
      {!(r.stuck && short) && <span className={r.openObjections > 0 && !r.stuck ? sales.late : records.secondary}>Needs {what}</span>}
    </>
  );
}

/** Its stage, and under it what it is waiting for. */
function StageCell({ reg: r }: { reg: RegistrationView }) {
  const { label, tone } = REGISTRATION_STAGE[r.stage];
  return (
    <span className={sales.status}>
      <Badge tone={tone}>{label}</Badge>
      <Waiting reg={r} />
    </span>
  );
}

const COLUMNS: Column<RegistrationView>[] = [
  {
    key: 'customer',
    header: 'Customer',
    render: (r) => (
      <IdentityCell
        icon={<RegistrationCar reg={r} />}
        primary={r.customerName}
        href={`/rto/${r.id}`}
        secondary={
          <>
            <Code>{r.bookingReference}</Code> · {r.rtoOffice}
          </>
        }
      />
    ),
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
          <ColourName name={r.colour} /> · <Code>{r.vin}</Code>
        </span>
      </div>
    ),
  },
  {
    key: 'application',
    header: 'Application',
    render: (r) =>
      r.applicationNumber ? (
        <div className={records.nameCell}>
          <Code>{r.applicationNumber}</Code>
          <span className={records.secondary}>{r.submittedOn ? `Submitted ${formatShortDate(r.submittedOn)}` : ''}</span>
        </div>
      ) : (
        <div className={records.nameCell}>
          <span>
            {r.checklistDone} of {r.checklistTotal} documents
          </span>
          <span className={records.secondary}>Not submitted</span>
        </div>
      ),
  },
  { key: 'fees', header: 'Fees', render: (r) => <span className={r.feeStatus === 'paid' ? records.muted : undefined}>{FEE_STATUS[r.feeStatus].label}</span> },
  { key: 'number', header: 'Registration no.', render: (r) => (r.registrationNumber ? <Code>{formatPlate(r.registrationNumber)}</Code> : <span className={records.muted}>—</span>) },
  { key: 'stage', header: 'Status', render: (r) => <StageCell reg={r} /> },
];

const PHONE: PhoneRow<RegistrationView> = {
  icon: (r) => <RegistrationCar reg={r} />,
  title: (r) => r.customerName,
  detail: (r) => `${r.model} ${r.variant}`,
  value: (r) => <Badge tone={REGISTRATION_STAGE[r.stage].tone}>{REGISTRATION_STAGE[r.stage].label}</Badge>,
  note: (r) =>
    !r.stuck && r.openObjections === 0 && r.registrationNumber ? formatPlate(r.registrationNumber) : <Waiting reg={r} short />,
  late: (r) => r.stuck || r.openObjections > 0,
  href: (r) => `/rto/${r.id}`,
};

/** Phones: registrations still in progress, by where they stand. */
function summarise(rows: RegistrationView[]): Summary {
  const open = rows.filter((r) => r.stage !== 'rc_received' && r.stage !== 'rejected');
  const count = (stages: RegistrationStage[]) => open.filter((r) => stages.includes(r.stage)).length;
  const stuck = rows.filter((r) => r.stuck).length;
  return {
    figure: String(open.length),
    unit: 'in progress',
    aside: stuck > 0 ? `${stuck} stuck` : undefined,
    parts: [
      { label: 'Preparing', value: count(['preparing']), colour: NEUTRAL },
      { label: 'With the RTO', value: count(['submitted', 'pending', 'approved']), colour: SERIES[0] },
      { label: 'Number allotted', value: count(['number_allotted', 'rc_generated']), colour: SERIES[2] },
    ],
  };
}

/** Vehicle registrations (RTO) for bookings, with their progress. */
export function RegistrationsView({ creating: startCreating = false, bookingId }: { creating?: boolean; bookingId?: string }) {
  const { can } = useAuth();
  const router = useRouter();
  const canWrite = can('bookings:write');
  const [creating, setCreating] = useState(startCreating);
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const debounced = useDebouncedValue(search.trim());
  const { state, reload } = useApiQuery(
    (signal) => listRegistrations({ search: debounced || undefined, ...(stage === STUCK ? { stuck: 'true' as const } : { stage: (stage || undefined) as RegistrationStage | undefined }) }, signal),
    [debounced, stage],
  );
  const filtered = Boolean(search || stage);
  const clear = () => {
    setSearch('');
    setStage('');
  };

  return (
    <div className={records.stack}>
      {creating && canWrite && <NewRegistration bookingId={bookingId} onClose={() => (startCreating ? router.push('/rto') : setCreating(false))} />}
      <TableCard
        page
        title="Registrations"
        count={state.status === 'success' ? state.data.length : undefined}
        one="registration"
        summary={state.status === 'success' ? summarise(state.data) : undefined}
        filters={
          <FilterBar active={filtered} onClear={clear} what="registrations">
            <TextField label="Search" type="search" placeholder="Customer, booking, VIN or number" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ComboField label="Status" placeholder="All registrations" options={STAGE_OPTIONS} value={stage} onChange={(e) => setStage(e.target.value)} />
          </FilterBar>
        }
        action={canWrite ? <Button variant="add" onClick={() => setCreating(true)}>New registration</Button> : undefined}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading registrations…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'papers'} title={filtered ? 'No registrations match these filters' : 'No registrations yet'}>
              {filtered ? 'Try a different search, or clear the filters.' : canWrite ? 'One starts when a booking is invoiced, or start it yourself.' : undefined}
            </EmptyState>
          }
        >
          {(rows) => (
            <DataTable
              columns={COLUMNS}
              phone={PHONE}
              rows={rows}
              getRowKey={(r) => r.id}
              caption="Registrations"
            />
          )}
        </AsyncContent>
      </TableCard>
    </div>
  );
}
