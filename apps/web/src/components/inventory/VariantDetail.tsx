'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { VariantView, VehicleView } from '@erp/shared-types';
import { bodyOf, CarIcon } from '@/components/charts/CarIcon';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Code, DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { errorMessage } from '@/lib/api/client';
import { deleteVariant, getVariant, listVehicles } from '@/lib/api/inventory';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatNumber, formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { BODY_TYPE, FUEL_TYPE, TRANSMISSION } from '@/lib/inventory/labels';
import { BookingCell, StockBadge, VEHICLE_PHONE, rupees } from './shared';
import { VariantForm } from './VariantForm';
import records from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { RowMenu } from '@/components/ui/RowMenu';
import { ColourList, ColourName } from '@/components/ui/Swatch';

const VEHICLE_COLUMNS: Column<VehicleView>[] = [
  {
    key: 'vehicle',
    header: 'Vehicle',
    render: (v) => (
      <IdentityCell
        icon={<CarIcon body={bodyOf(v.model)} state={v.stockState} width={38} />}
        primary={<Code>{v.id}</Code>}
        href={`/inventory/stock/${v.id}`}
        secondary={<ColourName name={v.colour} />}
      />
    ),
  },
  { key: 'vin', header: 'VIN', render: (v) => <Code>{v.vin}</Code> },
  { key: 'state', header: 'Status', render: (v) => <StockBadge state={v.stockState} /> },
  { key: 'arrived', header: 'Arrived', render: (v) => (v.receivedOn ? formatShortDate(v.receivedOn) : '—') },
  { key: 'booking', header: 'Booking', render: (v) => <BookingCell vehicle={v} /> },
];

/** A catalogue entry: specification, stock position and its vehicles. */
export function VariantDetail({ id, created = false }: { id: string; created?: boolean }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const { state, reload } = useApiQuery((signal) => getVariant(id, signal), [id], { keepData: true });
  const vehicles = useApiQuery((signal) => listVehicles({ variantId: id }, signal), [id]);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | undefined>(
    created ? { tone: 'success', text: 'Variant added to the catalogue.' } : undefined,
  );
  const [busy, setBusy] = useState(false);

  const remove = async (v: VariantView) => {
    if (!(await confirm({ title: `Delete ${v.model} ${v.variant}?`, message: 'It is removed from the catalogue. This cannot be undone.', confirmLabel: 'Delete variant', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deleteVariant(v.id);
      router.push('/inventory/catalogue');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/inventory/catalogue" className={records.back}>
        ← Catalogue
      </Link>
      {notFound ? (
        <Alert tone="error" title="Variant not found">
          There is no catalogue variant with ID {id}.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading variant…">
          {(v) => (
            <div className={records.stack}>
              <div className={records.titleRow}>
                <CarIcon body={v.bodyType} width={64} />
                <h1 className={records.heading}>
                  {v.model} {v.variant}
                </h1>
                {v.active ? <Badge tone="success">On sale</Badge> : <Badge>Inactive</Badge>}
                <span className={records.muted}>
                  {v.manufacturer} · {rupees(v.exShowroomPrice)}
                </span>
                <div className={records.titleActions}>
                  {can('vehicles:write') && (
                    <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                      Edit
                    </Button>
                  )}
                  <RowMenu
                    label={`More actions for ${v.model} ${v.variant}`}
                    disabled={busy}
                    items={[can('vehicles:delete') && { label: 'Delete', onSelect: () => void remove(v), danger: true }]}
                  />
                </div>
              </div>
              {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

              <Card title="Specification">
                {editing && (
                <Modal title={`Edit ${v.model} ${v.variant}`} size="lg" onClose={() => setEditing(false)}>
                  <VariantForm
                    variant={v}
                    onCancel={() => setEditing(false)}
                    onSaved={() => {
                      setEditing(false);
                      setNotice({ tone: 'success', text: 'Variant saved.' });
                      reload();
                    }}
                  />
                </Modal>
                )}
                  <dl className={records.details}>
                    <div>
                      <dt>Body</dt>
                      <dd>{BODY_TYPE[v.bodyType]}</dd>
                    </div>
                    <div>
                      <dt>Fuel</dt>
                      <dd>{FUEL_TYPE[v.fuelType]}</dd>
                    </div>
                    <div>
                      <dt>Transmission</dt>
                      <dd>{TRANSMISSION[v.transmission]}</dd>
                    </div>
                    <div>
                      <dt>Seats</dt>
                      <dd>{v.seatingCapacity}</dd>
                    </div>
                    <div>
                      <dt>Engine</dt>
                      <dd>{v.engine ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>Power</dt>
                      <dd>{v.powerBhp ? `${v.powerBhp} bhp` : '—'}</dd>
                    </div>
                    <div>
                      <dt>Mileage or range</dt>
                      <dd>{v.mileage ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>Indicative ex-showroom price</dt>
                      <dd>{rupees(v.exShowroomPrice)}</dd>
                    </div>
                    <div className={records.wide}>
                      <dt>Colours</dt>
                      <dd>
                        <ColourList names={v.colours} />
                      </dd>
                    </div>
                    {v.notes && (
                      <div className={records.wide}>
                        <dt>Notes</dt>
                        <dd>{v.notes}</dd>
                      </div>
                    )}
                  </dl>
              </Card>

              <Card
                title="Vehicles"
                tag={[
                  { label: `${v.available === 0 ? 'None' : formatNumber(v.available)} available${v.active && v.lowStock && v.available > 0 ? ' · low' : ''}`, tone: v.active && v.lowStock ? 'warning' : undefined },
                  `${formatNumber(v.reserved)} reserved`,
                  `${formatNumber(v.incoming)} incoming`,
                  v.waitingBookings > 0 && { label: `${plural(v.waitingBookings, 'booking')} waiting`, tone: 'warning' },
                ]}
                flush
              >
                <AsyncContent
                  state={vehicles.state}
                  onRetry={vehicles.reload}
                  loadingLabel="Loading vehicles…"
                  isEmpty={(rows) => rows.length === 0}
                  empty={<EmptyState art="garage" title="No vehicles of this variant yet" />}
                >
                  {(rows) => <DataTable compact columns={VEHICLE_COLUMNS} phone={{ ...VEHICLE_PHONE, title: (r) => r.colour, detail: (r) => r.booking?.customerName ?? r.id }} rows={rows} getRowKey={(r) => r.id} caption="Vehicles of this variant" isFaded={(r) => r.stockState === 'delivered'} />}
                </AsyncContent>
              </Card>
            </div>
          )}
        </AsyncContent>
      )}
    </>
  );
}
