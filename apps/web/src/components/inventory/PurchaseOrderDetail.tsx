'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PurchaseOrderDetail as Detail, PurchaseOrderLine, ProcurementCounts, PurchaseOrderUnitView } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { ColourName } from '@/components/ui/Swatch';
import { errorMessage } from '@/lib/api/client';
import {
  allocateUnits,
  cancelPurchaseOrder,
  deletePurchaseOrder,
  dispatchUnit,
  getPurchaseOrder,
  placePurchaseOrder,
  updateUnit,
} from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatShortDate, plural } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules, type Validator } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { UNIT_STATE } from '@/lib/inventory/labels';
import { OrderBadge, OrderCar, orderDaysLate, progressText } from './ProcurementView';
import { JourneyTrack } from '@/components/charts/JourneyTrack';
import { Amount } from '@/components/sales/BookingPanels';
import sales from '@/components/sales/Sales.module.css';
import { PurchaseOrderForm } from './PurchaseOrderForm';
import { nullable, optional, rupees, useVariants } from './shared';
import records from '@/components/ui/Records.module.css';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

type Line = PurchaseOrderLine & ProcurementCounts;
type Dialog =
  | { kind: 'place' }
  | { kind: 'cancel' }
  | { kind: 'edit' }
  | { kind: 'allocate'; lineId?: number }
  | { kind: 'unit'; unit: PurchaseOrderUnitView }
  | { kind: 'dispatch'; unit: PurchaseOrderUnitView };

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const splitVins = (text: string) => text.split(/[\s,]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);
const vinRule: Validator = (value) => (!value.trim() || VIN.test(value.trim().toUpperCase()) ? undefined : 'VIN must be 17 letters or digits (no I, O or Q)');

/** One purchase order: what was ordered, manufacturer allocation, dispatch, and how far each vehicle has got. */
export function PurchaseOrderDetail({ id, created = false }: { id: string; created?: boolean }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const canWrite = can('vehicles:write');
  const { state, reload } = useApiQuery((signal) => getPurchaseOrder(id, signal), [id], { keepData: true });
  const [dialog, setDialog] = useState<Dialog>();
  const [notice, setNotice] = useState<Notice | undefined>(created ? { tone: 'success', text: 'Draft order saved. Place it once it is confirmed with the manufacturer.' } : undefined);
  const [busy, setBusy] = useState(false);

  const done = (text: string) => {
    setNotice({ tone: 'success', text });
    setDialog(undefined);
    reload();
  };

  const remove = async (o: Detail) => {
    if (!(await confirm({ title: `Delete draft ${o.reference}?`, message: 'The planned order is removed. This cannot be undone.', confirmLabel: 'Delete draft', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deletePurchaseOrder(o.id);
      router.push('/inventory/procurement');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/inventory/procurement" className={records.back}>
        ← Procurement
      </Link>
      {notFound ? (
        <Alert tone="error" title="Purchase order not found">
          There is no purchase order with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading purchase order…">
          {(o) => {
            const placed = o.status === 'placed';
            const toDispatch = o.unitViews.filter((u) => !u.vehicleId);
            const step = canWrite && nextStep(o, toDispatch, setDialog);
            const lineColumns: Column<Line>[] = [
              {
                key: 'vehicle',
                header: 'Vehicle',
                render: (l) => (
                  <IdentityCell
                    icon={<CarIcon body={bodyOf(l.model)} width={38} />}
                    primary={`${l.model} ${l.variant}`}
                    secondary={<ColourName name={l.colour} />}
                  />
                ),
              },
              { key: 'qty', header: 'Ordered', align: 'right', render: (l) => l.ordered },
              { key: 'cost', header: 'Unit cost', align: 'right', render: (l) => (l.unitCost ? rupees(l.unitCost) : '—') },
              { key: 'allocated', header: 'Allocated', align: 'right', render: (l) => l.allocated },
              { key: 'dispatched', header: 'Dispatched', align: 'right', render: (l) => l.dispatched },
              { key: 'transit', header: 'In transit', align: 'right', render: (l) => l.inTransit },
              { key: 'received', header: 'Received', align: 'right', render: (l) => l.received },
              ...(canWrite && placed
                ? [
                    {
                      key: 'action',
                      header: 'Action',
                      align: 'right' as const,
                      render: (l: Line) =>
                        l.unallocated > 0 ? (
                          <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'allocate', lineId: l.id })} aria-label={`Allocate: ${l.model} ${l.variant}, ${l.colour}`}>
                            Allocate
                          </Button>
                        ) : (
                          <span className={records.muted}>All allocated</span>
                        ),
                    },
                  ]
                : []),
            ];
            const unitColumns: Column<PurchaseOrderUnitView>[] = [
              { key: 'no', header: '#', render: (u) => u.id },
              {
                key: 'vehicle',
                header: 'Vehicle',
                render: (u) => (
                  <IdentityCell
                    icon={<CarIcon body={bodyOf(u.model)} width={38} />}
                    primary={`${u.model} ${u.variant}`}
                    href={u.vehicleId ? `/inventory/stock/${u.vehicleId}` : undefined}
                    secondary={
                      <>
                        {u.vehicleId && (
                          <>
                            <Code>{u.vehicleId}</Code> ·{' '}
                          </>
                        )}
                        <ColourName name={u.colour} />
                      </>
                    }
                  />
                ),
              },
              {
                key: 'vin',
                header: 'VIN / engine',
                render: (u) =>
                  u.vin ? (
                    <div className={records.nameCell}>
                      <Code>{u.vin}</Code>
                      <span className={records.secondary}>{u.engineNumber ? <Code>{u.engineNumber}</Code> : 'Engine number to follow'}</span>
                    </div>
                  ) : (
                    <span className={records.muted}>To follow</span>
                  ),
              },
              { key: 'allocated', header: 'Allocated', render: (u) => formatShortDate(u.allocatedOn) },
              { key: 'dispatched', header: 'Dispatched', render: (u) => (u.dispatchedOn ? formatShortDate(u.dispatchedOn) : '—') },
              {
                key: 'arrival',
                header: 'Arrival',
                render: (u) => (u.receivedOn ? formatShortDate(u.receivedOn) : u.expectedOn ? <span className={records.muted}>Due {formatShortDate(u.expectedOn)}</span> : '—'),
              },
              { key: 'state', header: 'Status', render: (u) => <Badge tone={UNIT_STATE[u.state].tone}>{UNIT_STATE[u.state].label}</Badge> },
              ...(canWrite && placed
                ? [
                    {
                      key: 'action',
                      header: 'Action',
                      align: 'right' as const,
                      render: (u: PurchaseOrderUnitView) =>
                        u.vehicleId ? (
                          u.state === 'in_transit' ? (
                            <Link href={`/inventory/stock/${u.vehicleId}`} className={records.link}>
                              Receive →
                            </Link>
                          ) : (
                            <span className={records.muted}>In Inventory</span>
                          )
                        ) : (
                          <div className={records.titleActions}>
                            <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'dispatch', unit: u })} aria-label={`Dispatch vehicle ${u.id}`}>
                              Dispatch
                            </Button>
                            <RowMenu label={`More actions for vehicle ${u.id}`} items={[{ label: u.vin ? 'Edit VIN and engine' : 'Add VIN and engine', onSelect: () => setDialog({ kind: 'unit', unit: u }) }]} />
                          </div>
                        ),
                    },
                  ]
                : []),
            ];

            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>Purchase order {o.reference}</h1>
                  <OrderBadge order={o} />
                  <span className={records.muted}>
                    {plural(o.ordered, 'vehicle')} from {o.manufacturer}
                  </span>
                  <div className={records.titleActions}>
                    {canWrite && o.status === 'draft' && (
                      <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'edit' })} disabled={busy}>
                        Edit
                      </Button>
                    )}
                    <RowMenu
                      label={`More actions for ${o.reference}`}
                      disabled={busy}
                      items={[
                        canWrite && o.status !== 'cancelled' && o.dispatched === 0 && { label: 'Cancel order', onSelect: () => setDialog({ kind: 'cancel' }), danger: true },
                        can('vehicles:delete') && o.status === 'draft' && { label: 'Delete draft', onSelect: () => void remove(o), danger: true },
                      ]}
                    />
                  </div>
                </div>

                {step}
                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {o.status === 'cancelled' && (
                  <Alert tone="info" title="Cancelled">
                    {o.cancelledOn ? `On ${formatDate(o.cancelledOn)}. ` : ''}
                    {o.cancellationReason}
                  </Alert>
                )}

                {o.status !== 'cancelled' && <OrderJourneyCard order={o} />}

                <Card title="Order">
                  <div className={records.form}>
                  <div className={sales.amounts}>
                    <Amount label="Value at dealer cost" value={o.orderValue ? rupees(o.orderValue) : '—'} zero={!o.orderValue} />
                    <Amount label="Received" value={`${o.received} of ${o.ordered}`} zero={o.received === 0} />
                    <Amount label="Expected" value={o.expectedDeliveryDate ? formatShortDate(o.expectedDeliveryDate) : '—'} zero={!o.expectedDeliveryDate} />
                  </div>
                  <dl className={records.details}>
                    <div>
                      <dt>Order date</dt>
                      <dd>{o.orderDate ? formatDate(o.orderDate) : 'Not placed yet'}</dd>
                    </div>
                    <div>
                      <dt>On the way</dt>
                      <dd>{placed ? progressText(o) : `${plural(o.ordered, 'vehicle')} planned`}</dd>
                    </div>
                    {o.notes && (
                      <div className={records.wide}>
                        <dt>Notes</dt>
                        <dd>{o.notes}</dd>
                      </div>
                    )}
                  </dl>
                  <p className={records.muted}>Manufacturer invoices and payments are recorded by Finance.</p>
                  </div>
                </Card>

                <Card title="Vehicles ordered" tag={plural(o.ordered, 'vehicle')} flush>
                  <DataTable
                    columns={lineColumns}
                    phone={{
                      icon: (l) => <CarIcon body={bodyOf(l.model)} width={38} />,
                      title: (l) => `${l.quantity} × ${l.model} ${l.variant}`,
                      detail: (l) => `${l.colour}${l.unitCost ? ` · ${rupees(l.unitCost)} each` : ''}`,
                      value: (l) => `${l.received}/${l.ordered} received`,
                      note: (l) => (l.unallocated > 0 ? `${l.unallocated} to allocate` : l.inTransit > 0 ? `${l.inTransit} in transit` : undefined),
                      actions: (l) => [canWrite && placed && l.unallocated > 0 && { label: 'Allocate', onSelect: () => setDialog({ kind: 'allocate', lineId: l.id }), primary: true }],
                    }}
                    rows={o.lineCounts}
                    getRowKey={(l) => String(l.id)}
                    caption="Vehicles ordered"
                  />
                </Card>

                {placed && (
                  <Card title="Manufacturer allocation and dispatch" tag={plural(o.allocated, 'vehicle')} flush>
                    {o.unitViews.length === 0 ? (
                      <p className={records.muted} style={{ padding: 'var(--space-4)' }}>
                        No vehicles allocated yet. Record them as the manufacturer confirms them.
                      </p>
                    ) : (
                      <DataTable
                        columns={unitColumns}
                        phone={{
                          icon: (u) => <CarIcon body={bodyOf(u.model)} width={38} />,
                          title: (u) => `${u.model} ${u.variant}`,
                          detail: (u) => `${u.colour} · ${u.vin ?? 'VIN to follow'}`,
                          value: (u) => <Badge tone={UNIT_STATE[u.state].tone}>{UNIT_STATE[u.state].label}</Badge>,
                          note: (u) => (u.receivedOn ? `Arrived ${formatShortDate(u.receivedOn)}` : u.expectedOn ? `Due ${formatShortDate(u.expectedOn)}` : `Allocated ${formatShortDate(u.allocatedOn)}`),
                          href: (u) => (u.vehicleId ? `/inventory/stock/${u.vehicleId}` : undefined),
                          actions: (u) => [
                            canWrite && !u.vehicleId && { label: 'Dispatch', onSelect: () => setDialog({ kind: 'dispatch', unit: u }), primary: true },
                            canWrite && !u.vehicleId && { label: u.vin ? 'Edit VIN and engine' : 'Add VIN and engine', onSelect: () => setDialog({ kind: 'unit', unit: u }) },
                          ],
                        }}
                        rows={o.unitViews}
                        getRowKey={(u) => String(u.id)}
                        caption="Allocated vehicles"
                      />
                    )}
                  </Card>
                )}

                {dialog?.kind === 'edit' && <EditDialog order={o} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'place' && <PlaceDialog order={o} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'cancel' && <CancelDialog order={o} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'allocate' && <AllocateDialog order={o} lineId={dialog.lineId} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'unit' && <UnitDialog order={o} unit={dialog.unit} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'dispatch' && <DispatchDialog order={o} unit={dialog.unit} onClose={() => setDialog(undefined)} onDone={done} />}
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

/** The order's road: placed, allocated by the manufacturer, dispatched, then at the dealership. */
function OrderJourneyCard({ order: o }: { order: Detail }) {
  const placed = o.status === 'placed';
  const late = orderDaysLate(o);
  const count = (n: number) => (placed && n > 0 && n < o.ordered ? `${n} of ${o.ordered}` : undefined);
  return (
    <Card>
      <JourneyTrack
        label="Order progress"
        steps={[
          { label: placed ? 'Placed' : 'Planned', done: true, note: o.orderDate ? formatShortDate(o.orderDate) : 'Draft' },
          { label: 'Allocated', done: placed && o.allocated === o.ordered, note: count(o.allocated) },
          { label: 'Dispatched', done: placed && o.dispatched === o.ordered, note: count(o.dispatched) },
          {
            label: 'Received',
            done: o.progress === 'received',
            note: count(o.received) ?? (o.expectedDeliveryDate ? `Due ${formatShortDate(o.expectedDeliveryDate)}` : undefined),
          },
        ]}
        marker={<OrderCar order={o} width={44} />}
        late={late > 0 ? `${plural(late, 'day')} late` : undefined}
      />
    </Card>
  );
}

/** What the order waits for: placing, allocation, dispatch, or arrival (Inventory's Receiving). */
function nextStep(o: Detail, toDispatch: PurchaseOrderUnitView[], open: (d: Dialog) => void) {
  if (o.status === 'draft') {
    return (
      <NextStep title="Place the order" detail={`${plural(o.ordered, 'vehicle')} planned · confirm with the manufacturer`}>
        <Button onClick={() => open({ kind: 'place' })}>Place order</Button>
      </NextStep>
    );
  }
  if (o.status !== 'placed') return null;
  if (toDispatch.length > 0) {
    return (
      <NextStep title="Record the dispatch" detail={`${plural(toDispatch.length, 'allocated vehicle')} not yet dispatched`}>
        <Button onClick={() => open({ kind: 'dispatch', unit: toDispatch[0] })}>Dispatch</Button>
      </NextStep>
    );
  }
  if (o.unallocated > 0) {
    return (
      <NextStep title="Record the manufacturer's allocation" detail={`${plural(o.unallocated, 'vehicle')} not yet allocated`}>
        <Button onClick={() => open({ kind: 'allocate' })}>Allocate</Button>
      </NextStep>
    );
  }
  if (o.inTransit > 0) {
    const late = o.expectedDeliveryDate && o.expectedDeliveryDate < localToday();
    return (
      <NextStep title="Receive the vehicles" detail={`${plural(o.inTransit, 'vehicle')} in transit · then the arrival inspection`} late={late ? 'Past expected delivery' : undefined}>
        <Link href="/inventory/receiving" className={records.link}>
          Open Receiving →
        </Link>
      </NextStep>
    );
  }
  return null;
}

interface DialogProps {
  order: Detail;
  onClose: () => void;
  onDone: (text: string) => void;
}

function FormButtons({ onClose, submitting, label }: { onClose: () => void; submitting: boolean; label: string }) {
  return (
    <div className={records.formActions}>
      <Button variant="secondary" onClick={onClose} disabled={submitting}>
        Cancel
      </Button>
      <Button type="submit" loading={submitting}>
        {label}
      </Button>
    </div>
  );
}

function EditDialog({ order, onClose, onDone }: DialogProps) {
  const variants = useVariants();
  return (
    <Modal title={`Edit draft ${order.reference}`} size="lg" onClose={onClose}>
      <AsyncContent state={variants.state} onRetry={variants.reload} loadingLabel="Loading the catalogue…">
        {(rows) => <PurchaseOrderForm order={order} variants={rows} onCancel={onClose} onSaved={() => onDone('Draft saved.')} />}
      </AsyncContent>
    </Modal>
  );
}

function PlaceDialog({ order, onClose, onDone }: DialogProps) {
  const today = localToday();
  const [initialValues] = useState({ orderDate: today, expectedDeliveryDate: order.expectedDeliveryDate ?? '' });
  const form = useForm({
    initialValues,
    rules: { orderDate: [rules.required('Order date')] },
    onSubmit: async (values) => {
      await placePurchaseOrder(order.id, { orderDate: values.orderDate, expectedDeliveryDate: optional(values.expectedDeliveryDate) });
      onDone('Order placed. Record vehicles as the manufacturer allocates them.');
    },
  });
  return (
    <Modal title="Place order" description={`${order.reference} · ${plural(order.ordered, 'vehicle')}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <TextField label="Order date" type="date" required max={today} {...form.field('orderDate')} />
          <TextField label="Expected delivery" type="date" min={form.values.orderDate} {...form.field('expectedDeliveryDate')} />
        </div>
        <FormButtons onClose={onClose} submitting={form.submitting} label="Place order" />
      </form>
    </Modal>
  );
}

function CancelDialog({ order, onClose, onDone }: DialogProps) {
  const [initialValues] = useState({ reason: '' });
  const form = useForm({
    initialValues,
    rules: { reason: [rules.required('Reason')] },
    onSubmit: async (values) => {
      await cancelPurchaseOrder(order.id, { reason: values.reason });
      onDone('Order cancelled.');
    },
  });
  return (
    <Modal title="Cancel order" description={order.reference} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <TextAreaField label="Reason" required maxLength={500} {...form.field('reason')} />
        <FormButtons onClose={onClose} submitting={form.submitting} label="Cancel order" />
      </form>
    </Modal>
  );
}

/** The manufacturer allocates vehicles to a line: a number of them, or one per VIN when the VINs are known. */
function AllocateDialog({ order, lineId, onClose, onDone }: DialogProps & { lineId?: number }) {
  const today = localToday();
  const open = order.lineCounts.filter((l) => l.unallocated > 0);
  const [initialValues] = useState({ lineId: String(lineId ?? open[0]?.id ?? ''), allocatedOn: today, quantity: '1', vins: '' });
  const form = useForm({
    initialValues,
    rules: {
      lineId: [rules.required('Line')],
      allocatedOn: [rules.required('Allocation date')],
      vins: [(value) => {
        const bad = splitVins(value).find((v) => !VIN.test(v));
        return bad ? `${bad} is not a valid VIN (17 letters or digits, no I, O or Q)` : undefined;
      }],
    },
    onSubmit: async (values) => {
      const vins = splitVins(values.vins);
      await allocateUnits(order.id, {
        lineId: Number(values.lineId),
        allocatedOn: values.allocatedOn,
        ...(vins.length ? { vins } : { quantity: Number(values.quantity) || 1 }),
      });
      onDone(`${plural(vins.length || Number(values.quantity) || 1, 'vehicle')} allocated.`);
    },
  });
  const line = order.lineCounts.find((l) => String(l.id) === form.values.lineId);
  return (
    <Modal title="Record allocation" description={`${order.reference} · from the manufacturer`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <div className={records.full}>
            <SelectField
              label="Line"
              required
              options={open.map((l) => ({ value: String(l.id), label: `${l.model} ${l.variant}, ${l.colour} (${l.unallocated} to allocate)` }))}
              {...form.field('lineId')}
            />
          </div>
          <TextField label="Allocation date" type="date" required max={today} min={order.orderDate} {...form.field('allocatedOn')} />
          <TextField
            label="How many"
            inputMode="numeric"
            maxLength={2}
            hint={line ? `Up to ${line.unallocated}; ignored when VINs are given` : undefined}
            {...form.field('quantity')}
          />
          <div className={records.full}>
            <TextAreaField label="VINs (chassis numbers)" hint="Optional: one per line, one vehicle each. They can follow later." {...form.field('vins')} />
          </div>
        </div>
        <FormButtons onClose={onClose} submitting={form.submitting} label="Record allocation" />
      </form>
    </Modal>
  );
}

function UnitDialog({ order, unit, onClose, onDone }: DialogProps & { unit: PurchaseOrderUnitView }) {
  const [initialValues] = useState({ vin: unit.vin ?? '', engineNumber: unit.engineNumber ?? '' });
  const form = useForm({
    initialValues,
    rules: { vin: [vinRule], engineNumber: [(v) => (!v.trim() || v.trim().length >= 6 ? undefined : 'Engine number needs at least 6 characters')] },
    onSubmit: async (values) => {
      await updateUnit(order.id, unit.id, { vin: nullable(values.vin), engineNumber: nullable(values.engineNumber) });
      onDone('Vehicle details saved.');
    },
  });
  return (
    <Modal title="VIN and engine number" description={`${unit.model} ${unit.variant}, ${unit.colour} · vehicle ${unit.id}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <TextField label="VIN (chassis number)" maxLength={17} autoComplete="off" {...form.field('vin')} />
          <TextField label="Engine number" maxLength={30} autoComplete="off" {...form.field('engineNumber')} />
        </div>
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}

/** Dispatch creates the vehicle in Inventory (in transit); it is then received and inspected there. */
function DispatchDialog({ order, unit, onClose, onDone }: DialogProps & { unit: PurchaseOrderUnitView }) {
  const today = localToday();
  const [initialValues] = useState({
    vin: unit.vin ?? '',
    engineNumber: unit.engineNumber ?? '',
    dispatchedOn: today,
    expectedOn: order.expectedDeliveryDate && order.expectedDeliveryDate >= today ? order.expectedDeliveryDate : '',
    dispatchRef: '',
  });
  const form = useForm({
    initialValues,
    rules: {
      vin: [rules.required('VIN'), vinRule],
      engineNumber: [rules.required('Engine number'), rules.minLength('Engine number', 6)],
      dispatchedOn: [rules.required('Dispatch date')],
    },
    onSubmit: async (values) => {
      await dispatchUnit(order.id, unit.id, {
        vin: values.vin.trim().toUpperCase(),
        engineNumber: values.engineNumber,
        dispatchedOn: values.dispatchedOn,
        expectedOn: optional(values.expectedOn),
        dispatchRef: optional(values.dispatchRef),
      });
      onDone('Dispatched. The vehicle is in Inventory as in transit; receive and inspect it there when it arrives.');
    },
  });
  return (
    <Modal title="Record dispatch" description={`${unit.model} ${unit.variant}, ${unit.colour} · ${order.reference}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <TextField label="VIN (chassis number)" required maxLength={17} autoComplete="off" {...form.field('vin')} />
          <TextField label="Engine number" required maxLength={30} autoComplete="off" {...form.field('engineNumber')} />
          <TextField label="Dispatch date" type="date" required max={today} min={unit.allocatedOn} {...form.field('dispatchedOn')} />
          <TextField label="Expected arrival" type="date" min={form.values.dispatchedOn} {...form.field('expectedOn')} />
          <div className={records.full}>
            <TextField label="Dispatch reference" maxLength={60} hint="Manufacturer's dispatch or invoice number" {...form.field('dispatchRef')} />
          </div>
        </div>
        <FormButtons onClose={onClose} submitting={form.submitting} label="Record dispatch" />
      </form>
    </Modal>
  );
}
