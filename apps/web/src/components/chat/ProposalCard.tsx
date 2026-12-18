'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AiProposal, ConversationMessage } from '@erp/shared-types';
import { SendQuotation } from '@/components/sales/SendQuotation';
import { Button } from '@/components/ui/Button';
import { decideProposal } from '@/lib/api/ai';
import { errorMessage } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import styles from './ChatLauncher.module.css';

/** Where the saved record opens, from its ID. */
const RECORD: Record<AiProposal['action'], { href: (id: string) => string; open: string }> = {
  add_lead: { href: (id) => `/crm/leads/${id}`, open: 'Open lead' },
  schedule_follow_up: { href: (id) => (id.startsWith('CUS-') ? `/crm/customers/${id}` : `/crm/leads/${id}`), open: 'Open' },
  send_whatsapp: { href: (id) => `/crm/whatsapp/${id}`, open: 'Open chat' },
  draft_quotation: { href: (id) => `/sales/quotations/${id}`, open: 'Open quotation' },
  create_booking: { href: (id) => `/sales/bookings/${id}`, open: 'Open booking' },
  allocate_vehicle: { href: (id) => `/sales/bookings/${id}`, open: 'Open booking' },
  record_payment: { href: (id) => `/sales/bookings/${id}`, open: 'Open booking' },
  issue_invoice: { href: (id) => `/finance/invoices/${id}`, open: 'Open invoice' },
  mark_delivered: { href: (id) => `/sales/bookings/${id}`, open: 'Open booking' },
  update_registration: { href: (id) => `/rto/${id}`, open: 'Open registration' },
};

interface ProposalCardProps {
  conversationId: string;
  messageId: string;
  proposal: AiProposal;
  /** False while an answer is on its way, as it may replace this card. */
  enabled: boolean;
  onDecided: (message: ConversationMessage) => void;
  /** The user followed the link to the new record. */
  onOpen: () => void;
}

/** A change the assistant prepared. Only Confirm saves it, except a quotation, which is already saved and sent. */
export function ProposalCard({ conversationId, messageId, proposal, enabled, onDecided, onOpen }: ProposalCardProps) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();
  const { can } = useAuth();
  /** Under a saved quotation: whether it was sent, and another way to send it if not. */
  const [showSend, setShowSend] = useState(true);
  const [sentText, setSentText] = useState<string>();

  const decide = async (confirm: boolean) => {
    setWorking(true);
    setError(undefined);
    try {
      onDecided(await decideProposal(conversationId, messageId, confirm));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setWorking(false);
    }
  };

  const { href, open } = RECORD[proposal.action];
  const pending = proposal.status === 'pending';
  return (
    <section className={`${styles.card} ${pending ? styles.cardPending : ''}`} aria-label={proposal.title}>
      <h3 className={styles.cardTitle}>{proposal.title}</h3>
      <dl className={styles.cardFields}>
        {proposal.fields.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      {pending && proposal.warnings.map((w) => (
        <p key={w} className={styles.cardWarning}>
          {w}
        </p>
      ))}
      {error && (
        <p className={styles.cardError} role="alert">
          {error}
        </p>
      )}
      <div className={styles.cardFooter}>
        {pending ? (
          <>
            <Button size="sm" onClick={() => void decide(true)} disabled={working || !enabled}>
              {working ? 'Saving…' : 'Confirm'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void decide(false)} disabled={working || !enabled}>
              Cancel
            </Button>
          </>
        ) : proposal.status === 'confirmed' ? (
          <>
            <span className={styles.saved}>{proposal.action === 'send_whatsapp' ? 'Sent' : 'Saved'}</span>
            <Link href={href(proposal.recordId ?? '')} onClick={onOpen}>
              {open}
            </Link>
          </>
        ) : (
          <span className={styles.notSaved}>{proposal.status === 'cancelled' ? 'Cancelled. Nothing was saved.' : 'Replaced by a later one.'}</span>
        )}
      </div>
      {showSend && proposal.action === 'draft_quotation' && proposal.recordId && can('bookings:write') && can('customers:write') && (
        <div className={styles.cardSend}>
          <SendQuotation
            quotationId={proposal.recordId}
            onClose={() => setShowSend(false)}
            onSent={(text) => {
              setShowSend(false);
              setSentText(text);
            }}
          />
        </div>
      )}
      {sentText && (
        <p className={styles.cardSend} role="status">
          {sentText}
        </p>
      )}
    </section>
  );
}
