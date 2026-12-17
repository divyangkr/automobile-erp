'use client';

import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { VariantForm } from './VariantForm';

/** "Add variant" box. Without `onClose`, closing goes back to the catalogue. */
export function NewVariant({ onClose }: { onClose?: () => void }) {
  const { can } = useAuth();
  const router = useRouter();
  const close = onClose ?? (() => router.push('/inventory/catalogue'));
  return (
    <Modal title="Add variant" description="A model and variant for sale" size="lg" onClose={close}>
      {can('vehicles:write') ? (
        <VariantForm onCancel={close} onSaved={(v) => router.push(`/inventory/catalogue/${v.id}?created=1`)} />
      ) : (
        <Alert tone="error" title="Not allowed">
          Your role cannot change the catalogue.
        </Alert>
      )}
    </Modal>
  );
}
