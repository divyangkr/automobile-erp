'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Customer } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Avatar, Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { listCustomers } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { useDebouncedValue } from '@/lib/hooks/useDebouncedValue';
import { CustomerForm } from './CustomerForm';
import styles from '@/components/ui/Records.module.css';
import { FilterBar } from '@/components/ui/FilterBar';
import { Modal } from '@/components/ui/Modal';
import type { PhoneRow } from '@/components/ui/PhoneList';

/** Customer list with search and an "Add customer" form. */
export function CustomersList() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());
  const { state, reload } = useApiQuery((signal) => listCustomers(debouncedSearch, signal), [debouncedSearch]);
  const clear = () => setSearch('');
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<Customer>();

  const columns: Column<Customer>[] = [
    {
      key: 'name',
      header: 'Customer',
      render: (c) => (
        <IdentityCell icon={<Avatar name={c.fullName} />} primary={c.fullName} href={`/crm/customers/${c.id}`} secondary={<Code>{c.id}</Code>} />
      ),
    },
    { key: 'phone', header: 'Phone', render: (c) => c.phone },
    { key: 'email', header: 'Email', render: (c) => c.email ?? <span className={styles.muted}>—</span> },
    { key: 'city', header: 'City', render: (c) => c.city ?? <span className={styles.muted}>—</span> },
    { key: 'since', header: 'Customer since', render: (c) => formatShortDate(localToday(new Date(c.createdAt))) },
  ];

  const phone: PhoneRow<Customer> = {
    icon: (c) => <Avatar name={c.fullName} />,
    title: (c) => c.fullName,
    detail: (c) => [c.phone, c.city].filter(Boolean).join(' · '),
    note: (c) => `Since ${formatShortDate(localToday(new Date(c.createdAt)))}`,
    href: (c) => `/crm/customers/${c.id}`,
  };

  return (
    <>
      <div className={styles.stack}>
        {created && (
          <Alert tone="success">
            {created.fullName} added as {created.id}.{' '}
            <Link href={`/crm/customers/${created.id}`} className={styles.link}>
              Open profile →
            </Link>
          </Alert>
        )}
        {adding && (
          <Modal title="New customer" description="For walk-in buyers" onClose={() => setAdding(false)}>
            <CustomerForm
              onCancel={() => setAdding(false)}
              onSaved={(customer) => {
                setAdding(false);
                setCreated(customer);
                reload();
              }}
            />
          </Modal>
        )}
        <TableCard
          page
          title="Customers"
          count={state.status === 'success' ? state.data.length : undefined}
          one="customer"
          filters={
            <FilterBar active={Boolean(search)} onClear={clear} what="customers">
              <TextField
                label="Search"
                type="search"
                placeholder="Name, phone, email, city or customer ID"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterBar>
          }
          action={
            can('customers:write') ? (
              <Button
                variant="add"
                onClick={() => {
                  setAdding(true);
                  setCreated(undefined);
                }}
              >
                Add customer
              </Button>
            ) : undefined
          }
        >
          <AsyncContent
            state={state}
            onRetry={reload}
            loadingLabel="Loading customers…"
            isEmpty={(rows) => rows.length === 0}
            empty={<EmptyState onClear={search ? clear : undefined} art={search ? 'search' : 'people'} title={search ? 'No customers match this search' : 'No customers yet'} />}
          >
            {(rows) => <DataTable columns={columns} phone={phone} rows={rows} getRowKey={(c) => c.id} caption="Customers" />}
          </AsyncContent>
        </TableCard>
      </div>
    </>
  );
}
