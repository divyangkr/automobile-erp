'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';
import styles from './Modal.module.css';

export interface ConfirmOptions {
  title: string;
  /** One or two short sentences on what will happen. */
  message?: ReactNode;
  /** The action button, e.g. "Delete lead". Defaults to "Confirm". */
  confirmLabel?: string;
  /** The button that backs out. Defaults to "Go back". */
  cancelLabel?: string;
  /** `danger` for deleting, cancelling and other actions that cannot be undone. */
  tone?: 'primary' | 'danger';
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/** Hosts the app's confirmation box. Use `useConfirm()` in place of `window.confirm`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmOptions>();
  const resolver = useRef<(answer: boolean) => void>(undefined);

  const confirm = useCallback<Confirm>((options) => {
    resolver.current?.(false);
    setRequest(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const answer = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = undefined;
    setRequest(undefined);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <Modal title={request.title} role="alertdialog" hideClose onClose={() => answer(false)}>
          {request.message && <p className={styles.message}>{request.message}</p>}
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => answer(false)}>
              {request.cancelLabel ?? 'Go back'}
            </Button>
            <Button variant={request.tone ?? 'primary'} onClick={() => answer(true)} data-confirm autoFocus>
              {request.confirmLabel ?? 'Confirm'}
            </Button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

/** `if (!(await confirm({ title: 'Delete this lead?', tone: 'danger', confirmLabel: 'Delete' }))) return;` */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}
