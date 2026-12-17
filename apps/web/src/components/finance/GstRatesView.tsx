'use client';

import { useState } from 'react';
import type { FuelType, GstRate } from '@erp/shared-types';
import { nullable, optional } from '@/components/crm/shared';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { FieldGroup, SelectField, TextField } from '@/components/ui/FormField';
import { TableCard } from '@/components/ui/TableCard';
import { errorMessage } from '@/lib/api/client';
import { createGstRate, deleteGstRate, listGstRates, updateGstRate } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { rateLabel } from '@/lib/finance/labels';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { FUEL_TYPE, stringOptions } from '@/lib/inventory/labels';
import records from '@/components/ui/Records.module.css';
import { RowMenu } from '@/components/ui/RowMenu';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import type { PhoneRow } from '@/components/ui/PhoneList';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

const percent = (label: string) => (value: string) =>
  /^\d+(\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 100 ? undefined : `${label} must be a percentage from 0 to 100`;

/** The per-model GST and cess table used by invoices and revenue figures. Administrators edit it. */
export function GstRatesView() {
  const confirm = useConfirm();
  const { can } = useAuth();
  const canEdit = can('invoices:approve');
  const { state, reload } = useApiQuery(listGstRates, [], { keepData: true });
  const [editing, setEditing] = useState<GstRate | 'new'>();
  const [notice, setNotice] = useState<Notice>();

  const saved = (text: string) => {
    setEditing(undefined);
    setNotice({ tone: 'success', text });
    reload();
  };

  const remove = async (rate: GstRate) => {
    if (!(await confirm({ title: `Delete the rate for ${rate.model}${rate.fuelType ? ` (${FUEL_TYPE[rate.fuelType]})` : ''}?`, message: 'The default rate applies instead.', confirmLabel: 'Delete rate', tone: 'danger' }))) return;
    try {
      await deleteGstRate(rate.id);
      saved(`Rate for ${rate.model} deleted.`);
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    }
  };

  const rowActions = (r: GstRate) => [
    { label: 'Edit', ariaLabel: `Edit ${r.model}${r.fuelType ? ` ${r.fuelType}` : ''}`, onSelect: () => (setNotice(undefined), setEditing(r)) },
    { label: 'Delete', ariaLabel: `Delete ${r.model}${r.fuelType ? ` ${r.fuelType}` : ''}`, onSelect: () => void remove(r), danger: true },
  ];

  const phone: PhoneRow<GstRate> = {
    icon: (r) => <CarIcon body={bodyOf(r.model)} width={38} />,
    title: (r) => r.model,
    detail: (r) => (r.fuelType ? FUEL_TYPE[r.fuelType] : 'All fuel types'),
    value: (r) => `${r.gstRate}% GST`,
    note: (r) => (r.cessRate ? `+ ${r.cessRate}% cess` : 'No cess'),
    actions: canEdit ? rowActions : undefined,
  };

  const columns: Column<GstRate>[] = [
    { key: 'model', header: 'Model', render: (r) => <IdentityCell primary={r.model} /> },
    { key: 'fuel', header: 'Fuel type', render: (r) => (r.fuelType ? FUEL_TYPE[r.fuelType] : <span className={records.muted}>All</span>) },
    { key: 'rate', header: 'Rate', render: (r) => rateLabel(r) },
    { key: 'notes', header: 'Notes', render: (r) => r.notes ?? <span className={records.muted}>—</span> },
    ...(canEdit
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right' as const,
            render: (r: GstRate) => (
              <RowMenu
                label={`Actions for ${r.model}${r.fuelType ? ` ${r.fuelType}` : ''}`}
                items={rowActions(r)}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <div className={records.stack}>
        <Alert tone="warning" title="Illustrative rates">
          Demo rates, not verified: check with a tax adviser. Unlisted models use 28% GST. Issued invoices keep their rate.
        </Alert>
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        {editing && (
          <Modal onClose={() => setEditing(undefined)} title={editing === 'new' ? 'Add rate' : `Edit rate: ${editing.model}${editing.fuelType ? ` (${FUEL_TYPE[editing.fuelType]})` : ''}`}>
            <RateForm key={editing === 'new' ? 'new' : editing.id} rate={editing === 'new' ? undefined : editing} onCancel={() => setEditing(undefined)} onSaved={saved} />
          </Modal>
        )}
        <TableCard
          page
          title="GST rates"
          count={state.status === 'success' ? state.data.length : undefined}
          one="rate"
          action={canEdit ? <Button variant="add" onClick={() => (setNotice(undefined), setEditing('new'))}>Add rate</Button> : undefined}
        >
          <AsyncContent
            state={state}
            onRetry={reload}
            loadingLabel="Loading rates…"
            isEmpty={(rows) => rows.length === 0}
            empty={<EmptyState art="papers" title="No rates set">Every model uses the default of 28% GST.</EmptyState>}
          >
            {(rows) => <DataTable columns={columns} phone={phone} rows={rows} getRowKey={(r) => r.id} caption="GST rates" />}
          </AsyncContent>
        </TableCard>
      </div>
    </>
  );
}

function RateForm({ rate, onSaved, onCancel }: { rate?: GstRate; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState(() => ({
    model: rate?.model ?? '',
    fuelType: rate?.fuelType ?? '',
    gstRate: rate ? String(rate.gstRate) : '',
    cessRate: rate ? String(rate.cessRate) : '0',
    notes: rate?.notes ?? '',
  }));
  const form = useForm({
    initialValues,
    rules: {
      model: [rules.required('Model')],
      gstRate: [rules.required('GST rate'), percent('GST rate')],
      cessRate: [rules.required('Cess rate'), percent('Cess rate')],
    },
    onSubmit: async (values) => {
      if (rate) {
        await updateGstRate(rate.id, { gstRate: Number(values.gstRate), cessRate: Number(values.cessRate), notes: nullable(values.notes) });
        onSaved(`Rate for ${rate.model} saved.`);
      } else {
        const created = await createGstRate({
          model: values.model.trim(),
          fuelType: (values.fuelType as FuelType) || undefined,
          gstRate: Number(values.gstRate),
          cessRate: Number(values.cessRate),
          notes: optional(values.notes),
        });
        onSaved(`Rate for ${created.model} added: ${rateLabel(created)}.`);
      }
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <FieldGroup title="Applies to">
          <TextField label="Model" required maxLength={60} disabled={Boolean(rate)} placeholder="As in the catalogue, e.g. Compact SUV" {...form.field('model')} />
          <SelectField label="Fuel type" placeholder="All fuel types" disabled={Boolean(rate)} options={stringOptions(FUEL_TYPE)} {...form.field('fuelType')} />
        </FieldGroup>
        <FieldGroup title="Rates">
          <TextField label="GST (%)" required inputMode="decimal" {...form.field('gstRate')} />
          <TextField label="Cess (%)" required inputMode="decimal" {...form.field('cessRate')} />
          <TextField label="Notes" maxLength={300} {...form.field('notes')} />
        </FieldGroup>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {rate ? 'Save rate' : 'Add rate'}
        </Button>
      </div>
    </form>
  );
}
