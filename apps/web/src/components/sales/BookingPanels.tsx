'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { BookingDetail, DeliveryReadiness, Payment, PaymentMode, SalesExecutive } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Code, DataTable, type Column } from '@/components/ui/DataTable';
import { FieldGroup, RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { executiveName, executiveOptions, optional } from '@/components/crm/shared';
import { ApiError, errorMessage } from '@/lib/api/client';
import { addAdjustment, allocateVehicle, completeDelivery, listAllocationOptions, recordPayment, updateDelivery } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatShortDate } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { BookingRegistration } from '@/components/registrations/BookingRegistration';
import { PAYMENT_MODE, PAYMENT_PURPOSE, SALES_PAYMENT_MODES, labelOptions } from '@/lib/sales/labels';
import { rupees } from './shared';
import { PaymentReminder } from '@/components/finance/PaymentReminder';
import records from '@/components/ui/Records.module.css';
import styles from './Sales.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { ColourName } from '@/components/ui/Swatch';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { MoneyTile } from '@/components/ui/TableIcons';

export interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface PanelProps {
  booking: BookingDetail;
  onDone: (notice: Notice) => void;
}

/** The popups on a booking. The page holds which one is open, so that its "Next step" can open them too. */
export type BookingPanel = 'payment' | 'adjustment' | 'allocate' | 'prepare' | 'deliver';

interface CardPanelProps extends PanelProps {
  open: BookingPanel | undefined;
  setOpen: (panel: BookingPanel | undefined) => void;
  /** Offered as the page's next step, so not repeated on its card. */
  next?: BookingPanel;
}

const isActive = (b: BookingDetail) => b.status === 'confirmed' || b.status === 'allocated';

// ---------------------------------------------------------------- account and payments

const PAYMENT_COLUMNS: Column<Payment>[] = [
  { key: 'date', header: 'Received', render: (p) => formatShortDate(p.receivedOn) },
  { key: 'purpose', header: 'For', render: (p) => PAYMENT_PURPOSE[p.purpose ?? 'payment'] },
  { key: 'mode', header: 'Mode', render: (p) => PAYMENT_MODE[p.mode] },
  { key: 'reference', header: 'Reference', render: (p) => (p.reference ? <Code>{p.reference}</Code> : <span className={records.muted}>—</span>) },
  { key: 'amount', header: 'Amount', align: 'right', render: (p) => rupees(p.amount) },
];

export const PAYMENT_PHONE: PhoneRow<Payment> = {
  icon: () => <MoneyTile />,
  title: (p) => PAYMENT_MODE[p.mode],
  detail: (p) => [PAYMENT_PURPOSE[p.purpose ?? 'payment'], p.reference].filter(Boolean).join(' · '),
  value: (p) => rupees(p.amount),
  note: (p) => formatShortDate(p.receivedOn),
};

/** Payable, received and outstanding, the payments list, and the payment and adjustment forms. */
export function AccountCard({ booking: b, onDone, open, setOpen, next }: CardPanelProps) {
  const { can } = useAuth();
  const active = isActive(b);
  const canPay = can('payments:write') && active && b.outstanding > 0;
  const canAdjust = can('bookings:approve') && active && !b.invoice;
  const canRemind = (can('payments:write') || can('bookings:write')) && active && b.outstanding > 0 && Boolean(b.customerPhone);
  const payments = [...b.payments].sort((x, y) => x.receivedOn.localeCompare(y.receivedOn) || x.id.localeCompare(y.id));

  return (
    <Card
      title="Account"
      actions={
        (
          <div className={records.rowActions}>
            {canPay && next !== 'payment' && (
              <Button size="sm" variant="secondary" onClick={() => setOpen('payment')}>
                Record payment
              </Button>
            )}
            {canRemind && (
              <PaymentReminder
                size="sm"
                phone={b.customerPhone!}
                customerName={b.customerName}
                amount={b.outstanding}
                subject={`booking ${b.reference} (${b.model} ${b.variant})`}
                deliveryDate={b.expectedDeliveryDate}
              />
            )}
            {canAdjust && (
              <Button size="sm" variant="secondary" onClick={() => setOpen('adjustment')}>
                Adjust payable
              </Button>
            )}
          </div>
        )
      }
      flush
    >
      <div className={records.panel}>
        <div className={styles.amounts}>
          <Amount label="Payable" value={rupees(b.payable)} />
          <Amount label="Received" value={rupees(b.received)} />
          <Amount label="Outstanding" value={rupees(b.outstanding)} zero={b.outstanding === 0} />
        </div>
        {(b.adjustments ?? []).length > 0 && (
          <ul className={records.list}>
            {(b.adjustments ?? []).map((a, index) => (
              <li key={index} className={records.secondary}>
                Adjustment {a.amount > 0 ? '+' : ''}
                {rupees(a.amount)}: {a.reason} ({formatShortDate(a.recordedOn)}, {a.recordedBy})
              </li>
            ))}
          </ul>
        )}
        {b.invoice && active && (
          <p className={records.secondary}>
            Invoiced as {b.invoice.invoiceNumber}, so the payable is fixed.
          </p>
        )}
        {active && b.outstanding === 0 && !b.invoice && (
          <p className={records.secondary}>Paid in full. More can only be received after an administrator adjusts the payable amount.</p>
        )}
      </div>
      {canPay && open === 'payment' && (
        <Modal title="Record a payment" description={`Booking ${b.reference} · outstanding ${rupees(b.outstanding)}`} onClose={() => setOpen(undefined)}>
          <PaymentForm booking={b} onCancel={() => setOpen(undefined)} onSaved={(text) => (setOpen(undefined), onDone({ tone: 'success', text }))} />
        </Modal>
      )}
      {canAdjust && open === 'adjustment' && (
        <Modal title="Adjust the payable amount" description={`Booking ${b.reference} · payable ${rupees(b.payable)}`} onClose={() => setOpen(undefined)}>
          <AdjustmentForm booking={b} onCancel={() => setOpen(undefined)} onSaved={(text) => (setOpen(undefined), onDone({ tone: 'success', text }))} />
        </Modal>
      )}
      {payments.length === 0 ? (
        <EmptyState art="papers" title="No payments recorded" />
      ) : (
        <DataTable compact columns={PAYMENT_COLUMNS} phone={PAYMENT_PHONE} rows={payments} getRowKey={(p) => p.id} caption="Payments" />
      )}
    </Card>
  );
}

export function Amount({ label, value, zero = false }: { label: string; value: string; zero?: boolean }) {
  return (
    <div className={styles.amount}>
      <div className={styles.amountLabel}>{label}</div>
      <div className={`${styles.amountValue} ${zero ? records.zero : ''}`}>{value}</div>
    </div>
  );
}

const wholeAmount = (label: string, allowNegative = false) => (value: string) =>
  (allowNegative ? /^-?\d+$/ : /^\d+$/).test(value.trim()) && Number(value) !== 0 ? undefined : `${label} must be a whole number of rupees${allowNegative ? ', not zero' : ''}`;

/** A payment against a booking (on its invoice too, once invoiced); also opened from Finance → Payments. */
export function PaymentForm({ booking, onSaved, onCancel }: { booking: Pick<BookingDetail, 'id' | 'outstanding' | 'bookingDate'>; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState(() => ({ amount: String(booking.outstanding), mode: 'upi', receivedOn: localToday(), reference: '' }));
  const form = useForm({
    initialValues,
    rules: {
      amount: [
        rules.required('Amount'),
        wholeAmount('Amount'),
        (v) => (Number(v) <= booking.outstanding ? undefined : `The amount is more than the outstanding balance of ${rupees(booking.outstanding)}`),
      ],
      receivedOn: [rules.required('Received date')],
    },
    onSubmit: async (values) => {
      const saved = await recordPayment(booking.id, {
        amount: Number(values.amount),
        mode: values.mode as PaymentMode,
        receivedOn: values.receivedOn,
        reference: optional(values.reference),
      });
      onSaved(`${rupees(Number(values.amount))} recorded. Outstanding now ${rupees(saved.outstanding)}.`);
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <FieldGroup title="Payment">
          <RupeeField label="Amount (₹)" required hint={`Outstanding ${rupees(booking.outstanding)}`} {...form.field('amount')} />
          <SelectField label="Mode" required options={labelOptions(PAYMENT_MODE, SALES_PAYMENT_MODES)} {...form.field('mode')} />
        </FieldGroup>
        <FieldGroup title="Receipt">
          <TextField label="Received on" type="date" required min={booking.bookingDate} max={localToday()} {...form.field('receivedOn')} />
          <TextField label="Reference" maxLength={100} placeholder="UTR, cheque or receipt number" {...form.field('reference')} />
        </FieldGroup>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Record payment
        </Button>
      </div>
    </form>
  );
}

function AdjustmentForm({ booking, onSaved, onCancel }: { booking: BookingDetail; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState({ amount: '', reason: '' });
  const form = useForm({
    initialValues,
    rules: { amount: [rules.required('Amount'), wholeAmount('Amount', true)], reason: [rules.required('Reason'), rules.minLength('Reason', 3)] },
    onSubmit: async (values) => {
      const saved = await addAdjustment(booking.id, { amount: Number(values.amount), reason: values.reason.trim() });
      onSaved(`Adjustment recorded. Payable now ${rupees(saved.payable)}, outstanding ${rupees(saved.outstanding)}.`);
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <RupeeField
          label="Amount (₹)"
          required
          // Phones' number pads have no minus sign.
          inputMode="text"
          hint="Negative reduces the payable"
          {...form.field('amount')}
        />
        <TextField label="Reason" required maxLength={300} placeholder="e.g. Extra accessories fitted" {...form.field('reason')} />
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Record adjustment
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- vehicle

/** The allocated vehicle, and allocation from matching stock (Inventory permission). */
export function VehicleCard({ booking: b, onDone, open, setOpen, next }: CardPanelProps) {
  const { can } = useAuth();
  const canAllocate = canAllocateVehicle(b, can);
  const setChoosing = (choosing: boolean) => setOpen(choosing ? 'allocate' : undefined);
  const v = b.vehicle;

  return (
    <Card
      title="Vehicle"
      actions={
        canAllocate && next !== 'allocate' ? (
          <Button size="sm" variant="secondary" onClick={() => setChoosing(true)}>
            {b.vehicleId ? 'Change vehicle' : 'Allocate vehicle'}
          </Button>
        ) : undefined
      }
    >
      <div className={records.form}>
        {v ? (
          <dl className={records.details}>
            <div>
              <dt>Vehicle</dt>
              <dd>
                {can('vehicles:read') ? (
                  <Link href={`/inventory/stock/${v.id}`} className={records.link}>
                    {v.id}
                  </Link>
                ) : (
                  v.id
                )}
              </dd>
            </div>
            <div className={records.wide}>
              <dt>VIN</dt>
              <dd>{v.vin}</dd>
            </div>
            <div>
              <dt>Colour</dt>
              <dd>
                <ColourName name={v.colour} />
              </dd>
            </div>
            <div>
              <dt>Stock status</dt>
              <dd>{v.status === 'sold' ? 'Delivered' : v.status === 'allotted' ? 'Reserved, in the yard' : v.status}</dd>
            </div>
            <div>
              <dt>Allocated on</dt>
              <dd>{b.allocatedOn ? formatDate(b.allocatedOn) : '—'}</dd>
            </div>
          </dl>
        ) : (
          <p className={records.muted}>
            {b.status === 'cancelled'
              ? 'No vehicle: the booking was cancelled.'
              : canAllocate
                ? 'No vehicle allocated yet. Pick one from matching stock.'
                : 'No vehicle allocated yet. The inventory team allocates one from matching stock.'}
          </p>
        )}

        <AllocateVehicleDialog booking={b} onDone={onDone} open={open} setOpen={setOpen} />
      </div>
    </Card>
  );
}

/** Whether this user can allocate or change the vehicle of this booking (Inventory, before invoicing). */
export function canAllocateVehicle(b: BookingDetail, can: ReturnType<typeof useAuth>['can']): boolean {
  return can('vehicles:write') && can('vehicles:read') && isActive(b) && !b.invoice;
}

/** The "Allocate a vehicle" / "Change vehicle" popup, open when `open` is 'allocate'. Used with or without the Vehicle card. */
export function AllocateVehicleDialog({ booking: b, onDone, open, setOpen }: Omit<CardPanelProps, 'next'>) {
  const { can } = useAuth();
  const showPicker = canAllocateVehicle(b, can) && open === 'allocate';
  const setChoosing = (choosing: boolean) => setOpen(choosing ? 'allocate' : undefined);
  const options = useApiQuery((signal) => listAllocationOptions(b.id, signal), [b.id, b.vehicleId], { enabled: showPicker });
  const [vehicleId, setVehicleId] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const allocate = async (event: FormEvent) => {
    event.preventDefault();
    if (!vehicleId) return setError('Choose a vehicle');
    setSaving(true);
    setError(undefined);
    try {
      await allocateVehicle(b.id, vehicleId);
      setChoosing(false);
      setVehicleId('');
      onDone({ tone: 'success', text: `${vehicleId} allocated to this booking and reserved in Inventory.` });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (!showPicker) return null;
  return (
    <Modal
      title={b.vehicleId ? 'Change vehicle' : 'Allocate a vehicle'}
      description={`Booking ${b.reference} · ${b.model} ${b.variant} in ${b.colour}`}
      onClose={() => (setChoosing(false), setError(undefined))}
    >
      <AsyncContent
        state={options.state}
        onRetry={options.reload}
        loadingLabel="Finding matching vehicles…"
        isEmpty={(rows) => rows.filter((r) => r.id !== b.vehicleId).length === 0}
        empty={
          <EmptyState art="garage" title="No matching vehicle free">
            No {b.model} {b.variant} in {b.colour} is available: Inventory must receive and inspect a vehicle before it can be allocated.
          </EmptyState>
        }
      >
        {(rows) => (
          <form className={records.form} onSubmit={(event) => void allocate(event)} noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <SelectField
              label={b.vehicleId ? 'Change to' : 'Allocate vehicle'}
              placeholder="Choose a vehicle"
              options={rows
                .filter((r) => r.id !== b.vehicleId)
                .map((r) => ({ value: r.id, label: `${r.id} · ${r.vin} · in yard since ${r.receivedOn ? formatShortDate(r.receivedOn) : '—'}` }))}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              hint="Same model, variant and colour; oldest first"
            />
            <div className={records.formActions}>
              <Button variant="secondary" onClick={() => (setChoosing(false), setError(undefined))} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Allocate
              </Button>
            </div>
          </form>
        )}
      </AsyncContent>
    </Modal>
  );
}

// ---------------------------------------------------------------- delivery

const CHECKS: { key: Exclude<keyof DeliveryReadiness, 'ready' | 'handoverStatus'>; label: string }[] = [
  { key: 'vehicleAllocated', label: 'Vehicle allocated' },
  { key: 'vehicleReceived', label: 'Vehicle in the yard' },
  { key: 'fullyPaid', label: 'Paid in full' },
  { key: 'pdiDone', label: 'Pre-delivery inspection' },
  { key: 'documentsReady', label: 'Documents ready' },
  { key: 'accessoriesFitted', label: 'Accessories fitted' },
];

/** Readiness checklist, delivery preparation, and handover (which completes the sale). */
export function DeliveryCard({ booking: b, executives, onDone, open, setOpen, next }: CardPanelProps & { executives: SalesExecutive[] }) {
  const { can } = useAuth();
  const canWrite = can('bookings:write');
  const r = b.readiness;
  const preparing = canWrite && b.status === 'allocated';
  const finish = (notice: Notice) => (setOpen(undefined), onDone(notice));

  return (
    <Card
      title="Delivery"
      actions={
        preparing ? (
          <div className={records.rowActions}>
            {next !== 'prepare' && (
              <Button size="sm" variant="secondary" onClick={() => setOpen('prepare')}>
                Prepare handover
              </Button>
            )}
            {r.ready && next !== 'deliver' && (
              <Button size="sm" variant="secondary" onClick={() => setOpen('deliver')}>
                Hand over
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className={records.form}>
        <ul className={styles.checklist} aria-label="Delivery readiness">
          {CHECKS.map((check) => (
            <li key={check.key} className={styles.check}>
              <span className={`${styles.checkMark} ${r[check.key] ? styles.done : styles.pending}`} aria-hidden="true">
                {r[check.key] ? '✓' : ''}
              </span>
              {check.key === 'accessoriesFitted' && b.accessoriesCharges === 0 ? 'Accessories (none sold)' : check.label}
              <span className="visually-hidden">{r[check.key] ? ': done' : ': not yet'}</span>
            </li>
          ))}
        </ul>

        {b.status === 'completed' && b.delivery?.deliveredOn && (
          <dl className={records.details}>
            <div>
              <dt>Delivered on</dt>
              <dd>{formatDate(b.delivery.deliveredOn)}</dd>
            </div>
            <div>
              <dt>Handed over by</dt>
              <dd>{b.delivery.handedOverById ? executiveName(executives, b.delivery.handedOverById) : '—'}</dd>
            </div>
            {b.delivery.notes && (
              <div className={records.wide}>
                <dt>Notes</dt>
                <dd>{b.delivery.notes}</dd>
              </div>
            )}
          </dl>
        )}
        <BookingRegistration booking={b} onDone={onDone} />
        {b.status === 'confirmed' && <p className={records.muted}>Delivery can be prepared once a vehicle is allocated.</p>}
        {b.status === 'allocated' && !r.ready && (
          <p className={records.secondary}>Delivery needs every check above.</p>
        )}
        {preparing && open === 'prepare' && (
          <Modal title="Prepare the handover" description={`Booking ${b.reference} · ${b.customerName}`} onClose={() => setOpen(undefined)}>
            <PrepareDelivery booking={b} onDone={finish} onCancel={() => setOpen(undefined)} />
          </Modal>
        )}
        {preparing && r.ready && open === 'deliver' && (
          <Modal title="Hand over the vehicle" description={`${b.vehicleId} to ${b.customerName}`} onClose={() => setOpen(undefined)}>
            <CompleteDelivery booking={b} executives={executives} onDone={finish} onCancel={() => setOpen(undefined)} />
          </Modal>
        )}
      </div>
    </Card>
  );
}

function PrepareDelivery({ booking: b, onDone, onCancel }: PanelProps & { onCancel: () => void }) {
  const [scheduledOn, setScheduledOn] = useState(b.delivery?.scheduledOn ?? '');
  const [pdiDone, setPdiDone] = useState(b.delivery?.pdiDone ?? false);
  const [documentsReady, setDocumentsReady] = useState(b.delivery?.documentsReady ?? false);
  const [accessoriesFitted, setAccessoriesFitted] = useState(b.delivery?.accessoriesFitted ?? false);
  const [notes, setNotes] = useState(b.delivery?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const hasAccessories = b.accessoriesCharges > 0;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFormError(undefined);
    try {
      await updateDelivery(b.id, {
        scheduledOn: scheduledOn || null,
        pdiDone,
        documentsReady,
        ...(hasAccessories ? { accessoriesFitted } : {}),
        notes: notes.trim() || null,
      });
      onDone({ tone: 'success', text: 'Delivery preparation saved.' });
    } catch (e) {
      const fields = e instanceof ApiError ? e.fieldErrors : {};
      if (Object.keys(fields).length > 0) setErrors(fields);
      else setFormError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={records.form} onSubmit={(event) => void save(event)} noValidate>
      {(formError || errors.delivery) && <Alert tone="error">{formError ?? errors.delivery}</Alert>}
      <div className={styles.checkboxes}>
        <label className={styles.checkbox}>
          <input type="checkbox" checked={pdiDone} onChange={(e) => setPdiDone(e.target.checked)} /> Pre-delivery inspection done
        </label>
        <label className={styles.checkbox}>
          <input type="checkbox" checked={documentsReady} onChange={(e) => setDocumentsReady(e.target.checked)} /> Documents ready
        </label>
        {hasAccessories && (
          <label className={styles.checkbox}>
            <input type="checkbox" checked={accessoriesFitted} onChange={(e) => setAccessoriesFitted(e.target.checked)} /> Accessories fitted
          </label>
        )}
      </div>
      <div className={records.formGrid}>
        <TextField
          label="Delivery date"
          type="date"
          min={localToday()}
          value={scheduledOn}
          onChange={(e) => setScheduledOn(e.target.value)}
          error={errors.scheduledOn}
          hint="Agreed with the customer"
        />
        <TextField label="Notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} />
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save preparation
        </Button>
      </div>
    </form>
  );
}

function CompleteDelivery({ booking: b, executives, onDone, onCancel }: PanelProps & { executives: SalesExecutive[]; onCancel: () => void }) {
  const confirm = useConfirm();
  const { user } = useAuth();
  const [initialValues] = useState(() => ({
    deliveredOn: localToday(),
    handedOverById: executives.find((e) => e.id === (user?.employeeId ?? b.salesExecutiveId) && e.assignable)?.id ?? '',
    notes: '',
  }));
  const form = useForm({
    initialValues,
    rules: { deliveredOn: [rules.required('Delivery date')] },
    onSubmit: async (values) => {
      if (!(await confirm({ title: `Hand over ${b.vehicleId} to ${b.customerName}?`, message: 'This completes the sale and marks the vehicle sold.', confirmLabel: 'Hand over' }))) return;
      await completeDelivery(b.id, {
        deliveredOn: values.deliveredOn,
        handedOverById: optional(values.handedOverById),
        notes: optional(values.notes),
      });
      onDone({ tone: 'success', text: `Delivered. Sale ${b.reference} is complete and now counts in the sales figures.` });
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <TextField label="Delivered on" type="date" required min={b.allocatedOn} max={localToday()} {...form.field('deliveredOn')} />
        <SelectField label="Handed over by" placeholder="Not recorded" options={executiveOptions(executives, initialValues.handedOverById)} {...form.field('handedOverById')} />
      </div>
      <TextAreaField label="Handover notes" maxLength={500} {...form.field('notes')} />
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Mark delivered
        </Button>
      </div>
    </form>
  );
}
