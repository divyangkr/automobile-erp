'use client';

import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { QuickLeadForm } from './QuickLeadForm';
import { useSalesExecutives } from './shared';

/**
 * "New lead" box. After saving, opens the lead (and its quotation or test drive popup when asked). Without `onClose`
 * (the /crm/leads/new page) closing goes back to the list.
 */
export function NewLead({ onClose }: { onClose?: () => void }) {
  const { can } = useAuth();
  const router = useRouter();
  const executives = useSalesExecutives();
  const close = onClose ?? (() => router.push('/crm/leads'));

  return (
    <Modal title="New lead" description="A new enquiry" size="lg" onClose={close}>
      {can('leads:write') ? (
        <QuickLeadForm
          executives={executives}
          onCancel={close}
          onSaved={(lead, next) => {
            onClose?.();
            router.push(`/crm/leads/${lead.id}${next ? `?next=${next}` : ''}`);
          }}
        />
      ) : (
        <Alert tone="warning" title="Read-only access">
          Your role can view leads but not create them.
        </Alert>
      )}
    </Modal>
  );
}
