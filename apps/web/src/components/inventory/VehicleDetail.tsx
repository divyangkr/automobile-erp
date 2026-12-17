'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { VehicleDetail as Detail } from '@erp/shared-types';
import { JourneyTrack } from '@/components/charts/JourneyTrack';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { errorMessage } from '@/lib/api/client';
import { deleteVehicle, getVehicle, inspectVehicle, receiveVehicle } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatShortDate, plural } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { BODY_TYPE, FUEL_TYPE, TRANSMISSION } from '@/lib/inventory/labels';
import { AgeText, StockBadge, optional, rupees, useVariants } from './shared';
import { VehicleForm } from './VehicleForm';
import { WaitingBookings } from './WaitingBookings';
import records from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { ColourName } from '@/components/ui/Swatch';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

/** One vehicle: record, arrival and inspection, the booking holding it, and the catalogue specification. */
export function VehicleDetail({ id, created = false }: { id: string; created?: boolean }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const canWrite = can('vehicles:write');
  const { state, reload } = useApiQuery((signal) => getVehicle(id, signal), [id], { keepData: true });
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [notice, setNotice] = useState<Notice | undefined>(created ? { tone: 'success', text: 'Vehicle added to Inventory.' } : undefined);
  const [busy, setBusy] = useState(false);
  const variants = useVariants(canWrite && mode === 'edit');

  const done = (next: Notice) => {
    setNotice(next);
    setMode('view');
    reload();
  };

  const remove = async (v: Detail) => {
    if (!(await confirm({ title: `Delete vehicle ${v.id}?`, message: `VIN ${v.vin}. Only for a record entered by mistake. This cannot be undone.`, confirmLabel: 'Delete vehicle', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deleteVehicle(v.id);
      router.push('/inventory/stock');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/inventory/stock" className={records.back}>
        ← All stock
      </Link>
      {notFound ? (
        <Alert tone="error" title="Vehicle not found">
          There is no vehicle with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading vehicle…">
          {(v) => {
            const editable = v.status !== 'sold';
            const deletable = v.status !== 'allotted' && v.status !== 'sold' && !v.purchaseOrder;
            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>
                    {v.model} {v.variant}
                  </h1>
                  <StockBadge state={v.stockState} />
                  <span className={records.muted}>{v.id}</span>
                  <div className={records.titleActions}>
                    {canWrite && editable && (
                      <Button size="sm" variant="secondary" onClick={() => setMode('edit')} disabled={busy}>
                        Edit
                      </Button>
                    )}
                    <RowMenu
                      label={`More actions for ${v.id}`}
                      disabled={busy}
                      items={[can('vehicles:delete') && deletable && { label: 'Delete', onSelect: () => void remove(v), danger: true }]}
                    />
                  </div>
                </div>

                {canWrite && v.status === 'in_transit' && <ReceiveStep vehicle={v} onDone={done} />}
                {canWrite && v.status === 'received' && <InspectStep vehicle={v} onDone={done} />}

                <VehicleJourney vehicle={v} />

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                <StateAlert vehicle={v} />

                <Card title="Vehicle record">
                  {mode === 'edit' && (
                    <Modal title={`Edit vehicle ${v.id}`} size="lg" onClose={() => setMode('view')}>
                      <AsyncContent state={variants.state} onRetry={variants.reload} loadingLabel="Loading the catalogue…">
                        {(rows) => (
                          <VehicleForm
                            vehicle={v}
                            variants={rows}
                            onCancel={() => setMode('view')}
                            onSaved={() => done({ tone: 'success', text: 'Vehicle saved.' })}
                          />
                        )}
                      </AsyncContent>
                    </Modal>
                  )}
                  <VehicleRecord vehicle={v} />
                </Card>

                <div className={records.columns}>
                  <Card title="Arrival and inspection">
                    <dl className={records.details}>
                      <div>
                        <dt>{v.receivedOn ? 'Arrived' : 'Expected'}</dt>
                        <dd>{v.receivedOn ? formatDate(v.receivedOn) : v.expectedOn ? formatDate(v.expectedOn) : 'Not known'}</dd>
                      </div>
                      <div>
                        <dt>Age in yard</dt>
                        <dd>
                          <AgeText days={v.ageDays} />
                        </dd>
                      </div>
                      <div>
                        <dt>Inspection</dt>
                        <dd>
                          {v.inspection
                            ? `${v.inspection.result === 'passed' ? 'Passed' : 'Failed'} on ${formatDate(v.inspection.inspectedOn)}`
                            : v.receivedOn
                              ? 'Not yet inspected'
                              : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Inspected by</dt>
                        <dd>{v.inspectedByName ?? '—'}</dd>
                      </div>
                      {v.inspection?.notes && (
                        <div className={records.wide}>
                          <dt>Inspection notes</dt>
                          <dd>{v.inspection.notes}</dd>
                        </div>
                      )}
                    </dl>
                  </Card>
                  <Card title="Booking">
                    {v.booking ? (
                      <dl className={records.details}>
                        <div>
                          <dt>Booking</dt>
                          <dd>
                            <Link href={`/sales/bookings/${v.booking.id}`} className={records.link}>
                              {v.booking.reference}
                            </Link>
                          </dd>
                        </div>
                        <div>
                          <dt>Customer</dt>
                          <dd>{v.booking.customerName}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className={records.muted}>
                        {v.stockState === 'available'
                          ? 'Not reserved. Sales can allocate it to a matching booking.'
                          : 'Not reserved. It can be allocated once it has arrived and passed inspection.'}
                      </p>
                    )}
                  </Card>
                </div>

                {!v.booking && v.stockState === 'available' && can('bookings:read') && (
                  <WaitingBookings vehicle={v} onAllocated={(text) => done({ tone: 'success', text })} />
                )}

                {v.variantDetails && (
                  <Card
                    title="Specification"
                    tag={v.variantDetails.manufacturer}
                    actions={
                      <Link href={`/inventory/catalogue/${v.variantId}`} className={records.link}>
                        Catalogue entry →
                      </Link>
                    }
                  >
                    <dl className={records.details}>
                      <div>
                        <dt>Body</dt>
                        <dd>{BODY_TYPE[v.variantDetails.bodyType]}</dd>
                      </div>
                      <div>
                        <dt>Fuel and transmission</dt>
                        <dd>
                          {FUEL_TYPE[v.variantDetails.fuelType]} · {TRANSMISSION[v.variantDetails.transmission]}
                        </dd>
                      </div>
                      <div>
                        <dt>Engine</dt>
                        <dd>{v.variantDetails.engine ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>Indicative price</dt>
                        <dd>{rupees(v.variantDetails.exShowroomPrice)}</dd>
                      </div>
                    </dl>
                  </Card>
                )}
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

function StateAlert({ vehicle: v }: { vehicle: Detail }) {
  if (v.stockState === 'inspection_failed') {
    return (
      <Alert tone="error" title="Inspection failed">
        {v.inspection?.notes ?? 'No details recorded.'} Inspect it again once the problem is fixed.
      </Alert>
    );
  }
  if (v.stockState === 'delivered') {
    return (
      <Alert tone="info" title="Delivered">
        Handed over to the customer; no longer in stock.
      </Alert>
    );
  }
  return null;
}

function VehicleRecord({ vehicle: v }: { vehicle: Detail }) {
  return (
    <dl className={records.details}>
      <div>
        <dt>VIN (chassis number)</dt>
        <dd>{v.vin}</dd>
      </div>
      <div>
        <dt>Engine number</dt>
        <dd>{v.engineNumber}</dd>
      </div>
      <div>
        <dt>Colour</dt>
        <dd>
          <ColourName name={v.colour} />
        </dd>
      </div>
      <div>
        <dt>Fuel</dt>
        <dd>{FUEL_TYPE[v.fuelType]}</dd>
      </div>
      <div>
        <dt>Manufacturer reference</dt>
        <dd>{v.manufacturerRef ?? '—'}</dd>
      </div>
      {v.purchaseOrder && (
        <div>
          <dt>Purchase order</dt>
          <dd>
            <Link href={`/inventory/procurement/${v.purchaseOrder.id}`} className={records.link}>
              {v.purchaseOrder.reference}
            </Link>
          </dd>
        </div>
      )}
      <div>
        <dt>Purchase price</dt>
        <dd>{v.purchasePrice ? rupees(v.purchasePrice) : '—'}</dd>
      </div>
      {v.notes && (
        <div className={records.wide}>
          <dt>Notes</dt>
          <dd>{v.notes}</dd>
        </div>
      )}
    </dl>
  );
}

function ReceiveStep({ vehicle, onDone }: { vehicle: Detail; onDone: (notice: Notice) => void }) {
  const today = localToday();
  const [open, setOpen] = useState(false);
  const [initialValues] = useState({ receivedOn: today, notes: '' });
  const form = useForm({
    initialValues,
    rules: { receivedOn: [rules.required('Arrival date')] },
    onSubmit: async (values) => {
      await receiveVehicle(vehicle.id, { receivedOn: values.receivedOn, notes: optional(values.notes) });
      onDone({ tone: 'success', text: 'Arrival recorded. Inspect the vehicle to make it available to Sales.' });
    },
  });
  return (
    <>
      <NextStep
        title="Record the arrival"
        detail={vehicle.expectedOn ? `Expected ${formatDate(vehicle.expectedOn)}` : 'On its way from the manufacturer'}
        late={vehicle.expectedOn && vehicle.expectedOn < today ? `${plural(daysBetween(vehicle.expectedOn, today), 'day')} late` : undefined}
      >
        <Button onClick={() => setOpen(true)}>Record arrival</Button>
      </NextStep>
      {open && (
      <Modal title="Record arrival" description={`${vehicle.id} · ${vehicle.vin}`} onClose={() => setOpen(false)}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <TextField label="Arrival date" type="date" required max={today} {...form.field('receivedOn')} />
        </div>
        <TextAreaField label="Notes" maxLength={1000} hint="e.g. delivery note number" {...form.field('notes')} />
        <div className={records.formActions}>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={form.submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={form.submitting}>
            Record arrival
          </Button>
        </div>
      </form>
      </Modal>
      )}
    </>
  );
}

function InspectStep({ vehicle, onDone }: { vehicle: Detail; onDone: (notice: Notice) => void }) {
  const today = localToday();
  const [open, setOpen] = useState(false);
  const [initialValues] = useState({ result: '', inspectedOn: today, notes: '' });
  const form = useForm({
    initialValues,
    rules: {
      result: [rules.required('Result')],
      inspectedOn: [rules.required('Inspection date')],
    },
    onSubmit: async (values) => {
      // A failed inspection needs notes: the API checks this and the message shows under Notes.
      const result = values.result as 'passed' | 'failed';
      await inspectVehicle(vehicle.id, { result, inspectedOn: values.inspectedOn, notes: optional(values.notes) });
      setOpen(false);
      onDone(
        result === 'passed'
          ? { tone: 'success', text: 'Inspection passed. The vehicle is available for Sales to allocate.' }
          : { tone: 'info', text: 'Inspection failure recorded. The vehicle stays out of available stock.' },
      );
    },
  });
  return (
    <>
      <NextStep title={vehicle.stockState === 'inspection_failed' ? 'Inspect again once it is fixed' : 'Inspect the vehicle'} detail="A passed inspection makes it available to Sales">
        <Button onClick={() => setOpen(true)}>{vehicle.stockState === 'inspection_failed' ? 'Inspect again' : 'Inspect vehicle'}</Button>
      </NextStep>
      {open && (
      <Modal
        title={vehicle.stockState === 'inspection_failed' ? 'Inspect again' : 'Inspect vehicle'}
        description={`${vehicle.id} · ${vehicle.vin}`}
        onClose={() => setOpen(false)}
      >
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <SelectField
            label="Result"
            required
            placeholder="Choose the result"
            options={[
              { value: 'passed', label: 'Passed' },
              { value: 'failed', label: 'Failed' },
            ]}
            {...form.field('result')}
          />
          <TextField label="Inspection date" type="date" required min={vehicle.receivedOn} max={today} {...form.field('inspectedOn')} />
        </div>
        <TextAreaField
          label="Notes"
          maxLength={1000}
          required={form.values.result === 'failed'}
          hint={form.values.result === 'failed' ? 'What is wrong and what happens next' : 'Optional'}
          {...form.field('notes')}
        />
        <div className={records.formActions}>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={form.submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={form.submitting}>
            Save inspection
          </Button>
        </div>
      </form>
      </Modal>
      )}
    </>
  );
}

/** From the manufacturer to the customer. */
function VehicleJourney({ vehicle: v }: { vehicle: Detail }) {
  const day = (date?: string) => (date ? formatShortDate(date) : undefined);
  const passed = ['available', 'reserved', 'delivered'].includes(v.stockState);
  const failed = v.stockState === 'inspection_failed';
  return (
    <Card>
      <JourneyTrack
        label="Vehicle journey"
        steps={[
          { label: 'In transit', done: true, note: v.receivedOn ? undefined : v.expectedOn && `Expected ${formatShortDate(v.expectedOn)}` },
          { label: 'Arrived', done: v.stockState !== 'incoming', note: day(v.receivedOn) },
          { label: 'Inspected', done: passed, note: day(v.inspection?.inspectedOn) },
          { label: 'Reserved', done: v.stockState === 'reserved' || v.stockState === 'delivered', note: v.booking?.reference },
          { label: 'Delivered', done: v.stockState === 'delivered' },
        ]}
        marker={<CarIcon body={bodyOf(v.model)} state={v.stockState} width={44} />}
        late={failed ? 'Failed' : undefined}
      />
    </Card>
  );
}
