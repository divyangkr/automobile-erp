'use client';

import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useVariants } from './shared';
import { VehicleForm } from './VehicleForm';

/** Record a vehicle dispatched by the manufacturer (or one that has just arrived). Without `onClose`, closing goes back to stock. */
export function NewVehicle({ onClose }: { onClose?: () => void }) {
  const { can } = useAuth();
  const router = useRouter();
  const variants = useVariants(can('vehicles:write'));
  const close = onClose ?? (() => router.push('/inventory/stock'));

  return (
    <Modal title="Add incoming vehicle" description="Incoming from the manufacturer" size="lg" onClose={close}>
      {can('vehicles:write') ? (
        <AsyncContent
          state={variants.state}
          onRetry={variants.reload}
          loadingLabel="Loading the catalogue…"
          isEmpty={(rows) => !rows.some((v) => v.active)}
          empty={<EmptyState art="garage" title="No active catalogue variants">Add it to the catalogue first.</EmptyState>}
        >
          {(rows) => <VehicleForm variants={rows} onCancel={close} onSaved={(v) => router.push(`/inventory/stock/${v.id}?created=1`)} />}
        </AsyncContent>
      ) : (
        <Alert tone="error" title="Not allowed">
          Your role cannot add vehicles.
        </Alert>
      )}
    </Modal>
  );
}
