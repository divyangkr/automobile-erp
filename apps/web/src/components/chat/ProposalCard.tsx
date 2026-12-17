'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AiProposal, ConversationMessage } from '@erp/shared-types';
import { Button } from '@/components/ui/Button';
import { decideProposal } from '@/lib/api/ai';
import { errorMessage } from '@/lib/api/client';
import styles from './ChatLauncher.module.css';

const RECORD: Record<AiProposal['action'], { path: string; open: string }> = {
  add_lead: { path: '/crm/leads', open: 'Open lead' },
  draft_quotation: { path: '/sales/quotations', open: 'Open quotation' },
  record_payment: { path: '/sales/bookings', open: 'Open booking' },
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

/** A change the assistant prepared. Only Confirm saves it. */
export function ProposalCard({ conversationId, messageId, proposal, enabled, onDecided, onOpen }: ProposalCardProps) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();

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

  const { path, open } = RECORD[proposal.action];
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
            <span className={styles.saved}>Saved</span>
            <Link href={`${path}/${proposal.recordId}`} onClick={onOpen}>
              {open}
            </Link>
          </>
        ) : (
          <span className={styles.notSaved}>{proposal.status === 'cancelled' ? 'Cancelled. Nothing was saved.' : 'Replaced by a later one.'}</span>
        )}
      </div>
    </section>
  );
}
