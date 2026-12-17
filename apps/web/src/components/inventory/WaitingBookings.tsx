'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { BookingView, VehicleDetail } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { errorMessage } from '@/lib/api/client';
import { allocateVehicle, listBookings } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatShortDate, plural } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import records from '@/components/ui/Records.module.css';

/** Bookings without a car that this car can fill: same model, variant and colour; booked first, first in line. */
export function waitingFor(vehicle: Pick<VehicleDetail, 'model' | 'variant' | 'colour'>, bookings: BookingView[]): BookingView[] {
  return bookings
    .filter((b) => b.status === 'confirmed' && b.model === vehicle.model && b.variant === vehicle.variant && b.colour === vehicle.colour)
    .sort((a, b) => a.bookingDate.localeCompare(b.bookingDate) || a.id.localeCompare(b.id));
}

/** On an available, unreserved car: the bookings waiting for one like it, with Allocate (Inventory, administrators). */
export function WaitingBookings({ vehicle, onAllocated }: { vehicle: VehicleDetail; onAllocated: (text: string) => void }) {
  const { can } = useAuth();
  const confirm = useConfirm();
  const canAllocate = can('vehicles:write') && can('bookings:read');
  const { state, reload } = useApiQuery((signal) => listBookings({ status: 'confirmed' }, signal), [vehicle.id]);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const allocate = async (b: BookingView) => {
    if (!(await confirm({ title: `Allocate ${vehicle.id} to ${b.customerName}?`, message: `Booking ${b.reference}. The car is reserved for this booking.`, confirmLabel: 'Allocate' }))) return;
    setBusy(b.id);
    setError(undefined);
    try {
      await allocateVehicle(b.id, vehicle.id);
      onAllocated(`Allocated to ${b.customerName} (booking ${b.reference}).`);
    } catch (e) {
      setError(errorMessage(e));
      reload();
    } finally {
      setBusy(undefined);
    }
  };

  const waiting = state.status === 'success' ? waitingFor(vehicle, state.data) : [];
  return (
    <Card title="Waiting for this car" tag={state.status === 'success' ? plural(waiting.length, 'booking') : undefined} flush>
      {error && (
        <div className={records.panel}>
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <AsyncContent state={state} onRetry={reload} loadingLabel="Finding bookings…">
        {() =>
          waiting.length === 0 ? (
            <p className={`${records.panel} ${records.muted}`}>No booking is waiting for this model, variant and colour.</p>
          ) : (
            <ul className={records.list}>
              {waiting.map((b) => (
                <li key={b.id} className={records.listItem}>
                  <span className={records.nameCell}>
                    <Link href={`/sales/bookings/${encodeURIComponent(b.id)}`} className={records.link}>
                      {b.customerName}
                    </Link>
                    <span className={records.secondary}>
                      {b.reference} · booked {formatShortDate(b.bookingDate)}
                    </span>
                  </span>
                  {canAllocate && (
                    <Button size="sm" variant="secondary" loading={busy === b.id} disabled={busy !== undefined} onClick={() => void allocate(b)}>
                      Allocate
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </AsyncContent>
    </Card>
  );
}
