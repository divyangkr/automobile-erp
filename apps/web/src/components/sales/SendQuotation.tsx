'use client';

import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { errorMessage } from '@/lib/api/client';
import { setQuotationStatus } from '@/lib/api/sales';
import { getQuotationForWhatsApp, sendQuotationOnWhatsApp } from '@/lib/api/whatsapp';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from './SendQuotation.module.css';

interface SendQuotationProps {
  quotationId: string;
  /** "Not now". */
  onClose: () => void;
  /** Sent by the ERP, or marked sent after the user sent it from their own WhatsApp. */
  onSent: (text: string) => void;
}

/**
 * For a quotation that did not go out by itself: "Send to the customer?" with the message as they will read it. When WhatsApp does not let the dealership's number
 * write first (24-hour rule), it opens the user's own WhatsApp with the message typed in instead.
 */
export function SendQuotation({ quotationId, onClose, onSent }: SendQuotationProps) {
  const { state, reload } = useApiQuery((signal) => getQuotationForWhatsApp(quotationId, signal), [quotationId]);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string>();

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      onSent(done);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  };

  if (state.status === 'error') {
    return (
      <div className={styles.box}>
        <Alert tone="error">{state.message}</Alert>
        <div className={styles.actions}>
          <Button size="sm" variant="secondary" onClick={reload}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (state.status !== 'success') return <p className={styles.note}>Loading the message…</p>;

  const { customerName, phone, text, blocked, status } = state.data;
  if (status !== 'draft') return <p className={styles.note}>{status === 'sent' ? `Sent to ${customerName}.` : `This quotation is ${status}.`}</p>;
  const ownWhatsApp = blocked && phone ? `https://wa.me/91${phone}?text=${encodeURIComponent(text)}` : undefined;
  return (
    <div className={styles.box}>
      <p className={styles.question}>Send this quotation to {customerName} on WhatsApp?</p>
      <pre className={styles.message}>{text}</pre>
      {blocked && <Alert tone="info">{blocked}.{ownWhatsApp ? ' You can send it from your own WhatsApp.' : ''}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <div className={styles.actions}>
        {!blocked && (
          <Button size="sm" loading={busy} onClick={() => void run(() => sendQuotationOnWhatsApp(quotationId), `Sent to ${customerName} on WhatsApp.`)}>
            Send
          </Button>
        )}
        {ownWhatsApp && !opened && (
          <Button
            size="sm"
            onClick={() => {
              window.open(ownWhatsApp, '_blank', 'noopener,noreferrer');
              setOpened(true);
            }}
          >
            Open WhatsApp
          </Button>
        )}
        {ownWhatsApp && opened && (
          <Button size="sm" loading={busy} onClick={() => void run(() => setQuotationStatus(quotationId, 'sent'), 'Marked as sent to the customer.')}>
            I sent it
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={onClose} disabled={busy}>
          Not now
        </Button>
      </div>
    </div>
  );
}
