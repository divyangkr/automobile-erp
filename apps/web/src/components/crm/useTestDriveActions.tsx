'use client';

import { useState } from 'react';
import type { SalesExecutive, TestDriveView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { RowMenu } from '@/components/ui/RowMenu';
import { FieldGroup, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { errorMessage } from '@/lib/api/client';
import { createTestDrive, updateTestDrive } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { formatDate, formatTime } from '@/lib/format';
import {
  executiveOptions,
  optional,
  parseContact,
  useContactOptions,
  useTestDriveVehicles,
  vehicleOption,
} from './shared';
import type { ActivityOptions } from './useFollowUpActions';
import styles from '@/components/ui/Records.module.css';
import { TimeField } from '@/components/ui/TimeField';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const RATING_OPTIONS = [
  { value: '5', label: '5 · Excellent' },
  { value: '4', label: '4 · Good' },
  { value: '3', label: '3 · Average' },
  { value: '2', label: '2 · Poor' },
  { value: '1', label: '1 · Very poor' },
];

/** Schedule, complete (feedback and rating) and cancel a test drive, with their popups. */
export function useTestDriveActions({ executives, contact, defaultAssigneeId, onNotice, onChanged }: ActivityOptions) {
  const confirm = useConfirm();
  const [mode, setMode] = useState<{ kind: 'schedule' } | { kind: 'complete'; drive: TestDriveView }>();
  const [busyId, setBusyId] = useState<string>();

  const changed = (text: string) => {
    setMode(undefined);
    onNotice({ tone: 'success', text });
    onChanged();
  };

  const cancel = async (t: TestDriveView) => {
    if (!(await confirm({ title: 'Cancel this test drive?', message: `${t.contactName}, ${formatDate(t.scheduledOn)}. It stays on record as cancelled.`, confirmLabel: 'Cancel test drive', tone: 'danger' }))) return;
    setBusyId(t.id);
    onNotice(undefined);
    try {
      await updateTestDrive(t.id, { status: 'cancelled' });
      changed(`Test drive for ${t.contactName} cancelled.`);
    } catch (error) {
      onNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusyId(undefined);
    }
  };

  return {
    schedule: () => setMode({ kind: 'schedule' }),
    complete: (drive: TestDriveView) => setMode({ kind: 'complete', drive }),
    cancel,
    /** Complete, and Cancel in the row's menu. */
    rowActions: (t: TestDriveView) => (
      <div className={styles.rowActions}>
        <Button size="sm" variant="secondary" onClick={() => setMode({ kind: 'complete', drive: t })} disabled={busyId === t.id}>
          Complete
        </Button>
        <RowMenu label={`More for ${t.contactName}'s test drive`} disabled={busyId === t.id} items={[{ label: 'Cancel test drive', onSelect: () => void cancel(t), danger: true }]} />
      </div>
    ),
    dialogs: (
      <>
        {mode?.kind === 'schedule' && (
          <Modal title="Schedule a test drive" onClose={() => setMode(undefined)}>
            <ScheduleTestDriveForm
              contact={contact}
              executives={executives}
              defaultExecutiveId={defaultAssigneeId}
              onCancel={() => setMode(undefined)}
              onDone={() => changed('Test drive scheduled.')}
            />
          </Modal>
        )}
        {mode?.kind === 'complete' && (
          <Modal
            title={`Complete ${mode.drive.contactName}'s test drive`}
            description={`${mode.drive.vehicleLabel}, ${formatDate(mode.drive.scheduledOn)} ${formatTime(mode.drive.scheduledTime)}`}
            onClose={() => setMode(undefined)}
          >
            <CompleteTestDriveForm
              key={mode.drive.id}
              drive={mode.drive}
              onCancel={() => setMode(undefined)}
              onDone={() => changed(`Test drive for ${mode.drive.contactName} marked completed.`)}
            />
          </Modal>
        )}
      </>
    ),
  };
}

function ScheduleTestDriveForm({
  contact,
  executives,
  defaultExecutiveId,
  onCancel,
  onDone,
}: {
  contact?: { leadId?: string; customerId?: string };
  executives: SalesExecutive[];
  defaultExecutiveId?: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const { can } = useAuth();
  const canSeeVehicles = can('vehicles:read');
  const needsContact = !contact;
  const contacts = useContactOptions(needsContact);
  const vehicles = useTestDriveVehicles(canSeeVehicles);
  const form = useForm({
    initialValues: { contact: '', vehicleId: '', scheduledOn: localToday(), scheduledTime: '11:00', salesExecutiveId: executives.find((e) => e.id === defaultExecutiveId && e.assignable)?.id ?? '' },
    rules: {
      contact: needsContact ? [rules.required('Lead or customer')] : [],
      vehicleId: [rules.required('Vehicle')],
      scheduledOn: [rules.required('Date')],
      scheduledTime: [rules.required('Time')],
      salesExecutiveId: [rules.required('Sales executive')],
    },
    onSubmit: async (values) => {
      await createTestDrive({
        ...(contact ?? parseContact(values.contact)),
        vehicleId: values.vehicleId,
        scheduledOn: values.scheduledOn,
        scheduledTime: values.scheduledTime,
        salesExecutiveId: values.salesExecutiveId,
      });
      onDone();
    },
  });

  const vehicleHint = !canSeeVehicles
    ? 'Your role cannot view stock, so no vehicles can be chosen.'
    : vehicles.state.status === 'error'
      ? vehicles.state.message
      : vehicles.state.status === 'success' && vehicles.state.data.length === 0
        ? 'No vehicles are in stock.'
        : 'Only vehicles in stock can be test driven.';

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={styles.formGrid}>
        <FieldGroup title={needsContact ? 'Who and which car' : 'Car'}>
          {needsContact && (
            <SelectField
              label="Lead or customer"
              required
              placeholder={contacts.state.status === 'loading' ? 'Loading…' : 'Choose who is driving'}
              options={contacts.state.status === 'success' ? contacts.state.data : []}
              hint={contacts.state.status === 'error' ? contacts.state.message : undefined}
              {...form.field('contact')}
            />
          )}
          <SelectField
            label="Vehicle"
            required
            placeholder={vehicles.state.status === 'loading' && canSeeVehicles ? 'Loading…' : 'Choose a vehicle'}
            options={vehicles.state.status === 'success' ? vehicles.state.data.map(vehicleOption) : []}
            hint={vehicleHint}
            {...form.field('vehicleId')}
          />
        </FieldGroup>
        <FieldGroup title="Appointment">
          <TextField label="Date" type="date" required min={localToday()} {...form.field('scheduledOn')} />
          <TimeField label="Time" required value={form.values.scheduledTime} onChange={(time) => form.setValue('scheduledTime', time)} error={form.errors.scheduledTime} />
          <SelectField
            label="Sales executive"
            required
            placeholder="Choose a sales executive"
            options={executiveOptions(executives)}
            {...form.field('salesExecutiveId')}
          />
        </FieldGroup>
      </div>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Schedule
        </Button>
      </div>
    </form>
  );
}

function CompleteTestDriveForm({ drive, onCancel, onDone }: { drive: TestDriveView; onCancel: () => void; onDone: () => void }) {
  const form = useForm({
    initialValues: { feedback: drive.feedback ?? '', rating: drive.rating ? String(drive.rating) : '' },
    onSubmit: async (values) => {
      await updateTestDrive(drive.id, {
        status: 'completed',
        feedback: optional(values.feedback),
        rating: values.rating ? Number(values.rating) : undefined,
      });
      onDone();
    },
  });

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={styles.formGrid}>
        <TextAreaField label="Customer feedback" placeholder="What the customer liked or disliked" maxLength={1000} {...form.field('feedback')} />
        <SelectField label="Rating" placeholder="Not rated" options={RATING_OPTIONS} {...form.field('rating')} />
      </div>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Back
        </Button>
        <Button type="submit" loading={form.submitting}>
          Mark completed
        </Button>
      </div>
    </form>
  );
}
