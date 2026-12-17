'use client';

import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { EmployeeForm } from './EmployeeForm';

/** "New employee" box. The employee ID is assigned when saved. Without `onClose`, closing goes back to the directory. */
export function NewEmployee({ onClose }: { onClose?: () => void }) {
  const { can } = useAuth();
  const router = useRouter();
  const close = onClose ?? (() => router.push('/employees'));
  return (
    <Modal title="New employee" description="Employee ID assigned on saving" size="lg" onClose={close}>
      {can('employees:write') ? (
        <EmployeeForm onCancel={close} onSaved={(e) => router.push(`/employees/${encodeURIComponent(e.id)}?created=1`)} />
      ) : (
        <Alert tone="error" title="Not allowed">
          Your role cannot add employees.
        </Alert>
      )}
    </Modal>
  );
}
