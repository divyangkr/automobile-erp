'use client';

import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { PurchaseOrderForm, type DraftLine } from './PurchaseOrderForm';
import { useVariants } from './shared';

/** A new purchase order (saved as a draft). Without `onClose`, closing goes back to Procurement. */
export function NewPurchaseOrder({ start, onClose }: { start?: DraftLine[]; onClose?: () => void }) {
  const { can } = useAuth();
  const router = useRouter();
  const variants = useVariants(can('vehicles:write'));
  const close = onClose ?? (() => router.push('/inventory/procurement'));

  return (
    <Modal title="New purchase order" description="To the manufacturer" size="lg" onClose={close}>
      {can('vehicles:write') ? (
        <AsyncContent
          state={variants.state}
          onRetry={variants.reload}
          loadingLabel="Loading the catalogue…"
          isEmpty={(rows) => !rows.some((v) => v.active)}
          empty={<EmptyState art="garage" title="No active catalogue variants">Add it to the catalogue first.</EmptyState>}
        >
          {(rows) => <PurchaseOrderForm variants={rows} start={start} onCancel={close} onSaved={(o) => router.push(`/inventory/procurement/${o.id}?created=1`)} />}
        </AsyncContent>
      ) : (
        <Alert tone="error" title="Not allowed">
          Your role cannot order vehicles.
        </Alert>
      )}
    </Modal>
  );
}
