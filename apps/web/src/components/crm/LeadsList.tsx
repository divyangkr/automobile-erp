'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { LeadSource, LeadStatus, LeadView } from '@erp/shared-types';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listLeads } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { LEAD_SOURCE, LEAD_STATUS, options } from '@/lib/crm/labels';
import { formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { DueText, DueBadge, executiveName, staffFilterOptions, useSalesExecutives } from './shared';
import styles from '@/components/ui/Records.module.css';
import { ComboField } from '@/components/ui/ComboField';
import { FilterBar } from '@/components/ui/FilterBar';
import { NewLead } from './NewLead';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { SERIES } from '@/components/charts/palette';
import type { Summary } from '@/components/ui/SummaryCard';
import { localToday } from '@/lib/dashboard/date-range';

// Converted leads live on as customers (profile and activity), so the list leaves them out.
// Confirmed leads are customers now: listed only when asked for, or when a search finds them.
const STATUS_FILTERS = [{ value: 'active', label: 'Active (not lost)' }, ...options(LEAD_STATUS)];

const isOpen = (l: LeadView) => l.status !== 'converted' && l.status !== 'lost';

const PHONE: PhoneRow<LeadView> = {
  icon: (l) => <Avatar name={l.fullName} />,
  title: (l) => l.fullName,
  detail: (l) => [l.modelOfInterest, LEAD_SOURCE[l.source]].filter(Boolean).join(' · '),
  value: (l) => <Badge tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Badge>,
  note: (l) => (l.nextFollowUpOn ? <DueText date={l.nextFollowUpOn} /> : isOpen(l) ? 'Nothing planned' : undefined),
  late: (l) => Boolean(l.nextFollowUpOn && l.nextFollowUpOn < localToday()),
  href: (l) => `/crm/leads/${l.id}`,
};

function summarise(rows: LeadView[]): Summary {
  const count = (status: LeadStatus) => rows.filter((l) => l.status === status).length;
  return {
    figure: String(rows.filter(isOpen).length),
    unit: 'open',
    aside: plural(rows.length, 'lead'),
    parts: [
      { label: 'New', value: count('new'), colour: SERIES[0] },
      { label: 'Contacted', value: count('contacted'), colour: SERIES[1] },
      { label: 'Interested', value: count('interested'), colour: SERIES[2] },
    ],
  };
}

/** Leads with search and filters. ?status= in the URL presets the status filter (used by the overview). */
export function LeadsList() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const executives = useSalesExecutives();

  const [search, setSearch] = useState(params.get('search') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [source, setSource] = useState('');
  const [assignedToId, setAssignedToId] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());

  const { state, reload } = useApiQuery(
    async (signal) => {
      const rows = await listLeads(
        {
          search: debouncedSearch || undefined,
          status: status && status !== 'active' ? (status as LeadStatus) : undefined,
          source: (source as LeadSource) || undefined,
          assignedToId: assignedToId || undefined,
        },
        signal,
      );
      const current = status === 'converted' || (debouncedSearch && !status) ? rows : rows.filter((l) => l.status !== 'converted');
      return status === 'active' ? current.filter((l) => l.status !== 'lost') : current;
    },
    [debouncedSearch, status, source, assignedToId],
  );

  const filtered = Boolean(search || status || source || assignedToId);
  const clear = () => {
    setSearch('');
    setStatus('');
    setSource('');
    setAssignedToId('');
  };

  const columns: Column<LeadView>[] = [
    {
      key: 'lead',
      header: 'Lead',
      render: (l) => (
        <IdentityCell
          icon={<Avatar name={l.fullName} />}
          primary={l.fullName}
          href={`/crm/leads/${l.id}`}
          secondary={
            <>
              <Code>{l.id}</Code> · {l.phone ?? l.email}
            </>
          }
        />
      ),
    },
    { key: 'model', header: 'Interested in', wrap: true, render: (l) => l.modelOfInterest ?? <span className={styles.muted}>—</span> },
    { key: 'source', header: 'Source', render: (l) => LEAD_SOURCE[l.source] },
    { key: 'status', header: 'Status', render: (l) => <Badge tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Badge> },
    { key: 'assigned', header: 'Assigned to', render: (l) => executiveName(executives, l.assignedToId) },
    { key: 'enquiry', header: 'Enquiry', render: (l) => formatShortDate(l.enquiryDate) },
    {
      key: 'next',
      header: 'Next follow-up',
      render: (l) => (l.nextFollowUpOn ? <DueBadge date={l.nextFollowUpOn} /> : <span className={styles.muted}>—</span>),
    },
  ];

  return (
    <>
      {creating && <NewLead onClose={() => setCreating(false)} />}
      <TableCard
        page
        title="Leads"
        count={state.status === 'success' ? state.data.length : undefined}
        one="lead"
        summary={state.status === 'success' ? summarise(state.data) : undefined}
        filters={
          <FilterBar active={filtered} onClear={clear} what="leads">
            <TextField
              label="Search"
              type="search"
              placeholder="Name, phone, email, model or lead ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ComboField label="Status" placeholder="All statuses" options={STATUS_FILTERS} value={status} onChange={(e) => setStatus(e.target.value)} />
            <ComboField label="Source" placeholder="All sources" options={options(LEAD_SOURCE)} value={source} onChange={(e) => setSource(e.target.value)} />
            <ComboField
              label="Assigned to"
              placeholder="All executives"
              options={[{ value: 'unassigned', label: 'Unassigned' }, ...staffFilterOptions(executives)]}
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
            />
          </FilterBar>
        }
        action={can('leads:write') ? <Button variant="add" onClick={() => setCreating(true)}>New lead</Button> : undefined}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading leads…"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState onClear={filtered ? clear : undefined} art={filtered ? 'search' : 'people'} title={filtered ? 'No leads match these filters' : 'No leads yet'}>
              {filtered ? 'Try a different search, or clear the filters.' : can('leads:write') ? 'Add the first enquiry with "New lead".' : undefined}
            </EmptyState>
          }
        >
          {(rows) => <DataTable columns={columns} phone={PHONE} rows={rows} getRowKey={(l) => l.id} caption="Leads" isFaded={(l) => l.status === 'lost'} />}
        </AsyncContent>
      </TableCard>
    </>
  );
}
