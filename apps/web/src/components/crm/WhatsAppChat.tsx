'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { ConversationMessage, WhatsAppConversationDetail } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextAreaField } from '@/components/ui/FormField';
import { errorMessage } from '@/lib/api/client';
import { plural } from '@/lib/format';
import { getWhatsAppChat, replyOnWhatsApp, setWhatsAppHandover } from '@/lib/api/whatsapp';
import { useAuth } from '@/lib/auth/AuthProvider';
import { CHAT_STATE, chatName, chatState, chatTime, whatsAppNumber } from '@/lib/crm/whatsapp';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import records from '@/components/ui/Records.module.css';
import styles from './WhatsAppChat.module.css';

const REFRESH_MS = 10_000;
const MAX_LENGTH = 4000;

function who(m: ConversationMessage): { side: 'customer' | 'reply' | 'system'; label: string } {
  if (m.role === 'user') return { side: 'customer', label: 'Customer' };
  if (m.author === 'staff') return { side: 'reply', label: 'Staff' };
  if (m.author === 'system') return { side: 'system', label: 'Automatic notice' };
  return { side: 'reply', label: 'AI' };
}

function Thread({ messages }: { messages: ConversationMessage[] }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length]);
  return (
    <div className={styles.thread} aria-label="Messages">
      {messages.map((m) => {
        const { side, label } = who(m);
        return (
          <div key={m.id} className={`${styles.message} ${styles[side]}`}>
            <p className={styles.bubble}>{m.text}</p>
            <span className={styles.meta}>
              {label} · {chatTime(m.at)}
            </span>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

function ReplyForm({ chat, onSent }: { chat: WhatsAppConversationDetail; onSent: (next: WhatsAppConversationDetail) => void }) {
  const form = useForm({
    initialValues: { message: '' },
    rules: { message: [rules.required('Reply')] },
    onSubmit: async ({ message }) => {
      onSent(await replyOnWhatsApp(chat.id, message.trim()));
      form.reset();
    },
  });
  return (
    <form className={styles.composer} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <TextAreaField label="Reply" rows={3} maxLength={MAX_LENGTH} hint={chat.handover ? undefined : 'Sending takes over from the AI'} {...form.field('message')} />
      <div className={styles.composerActions}>
        <Button type="submit" loading={form.submitting}>
          Send on WhatsApp
        </Button>
      </div>
    </form>
  );
}

/** One WhatsApp chat: the whole thread, a reply box inside the 24-hour window, and taking over from the AI. */
export function WhatsAppChat({ id }: { id: string }) {
  const { can } = useAuth();
  const canWrite = can('customers:write');
  const { state, reload } = useApiQuery((signal) => getWhatsAppChat(id, signal), [id], { keepData: true });
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string }>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const handover = async (takeOver: boolean) => {
    setBusy(true);
    try {
      await setWhatsAppHandover(id, takeOver);
      setNotice({ tone: 'success', text: takeOver ? 'You have taken over. The AI will not answer until you hand it back.' : 'Handed back. The AI answers the next message.' });
      reload();
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/crm/whatsapp" className={records.back}>
        ← All WhatsApp chats
      </Link>
      {notFound ? (
        <Alert tone="error" title="Chat not found">
          There is no WhatsApp chat with ID {id}.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading chat…">
          {(chat) => {
            const shown = CHAT_STATE[chatState(chat)];
            const active = chat.status === 'active';
            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>{chatName(chat)}</h1>
                  <Badge tone={shown.tone}>{shown.label}</Badge>
                  {chat.contactName && <span className={records.muted}>{whatsAppNumber(chat.contact)}</span>}
                  <div className={records.titleActions}>
                    {chat.leadId && (
                      <Link href={`/crm/leads/${encodeURIComponent(chat.leadId)}`} className={records.link}>
                        Open lead
                      </Link>
                    )}
                    {!chat.leadId && chat.customerId && (
                      <Link href={`/crm/customers/${encodeURIComponent(chat.customerId)}`} className={records.link}>
                        Open customer
                      </Link>
                    )}
                    {canWrite && active && (
                      <Button size="sm" variant="secondary" loading={busy} onClick={() => void handover(!chat.handover)}>
                        {chat.handover ? 'Hand back to AI' : 'Take over'}
                      </Button>
                    )}
                  </div>
                </div>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                <Card title="Conversation" tag={plural(chat.messages.length, 'message')}>
                  <Thread messages={chat.messages} />
                  {!canWrite ? null : !active ? (
                    <p className={records.muted}>This chat has closed. A new one starts when the customer writes again.</p>
                  ) : chat.windowOpen ? (
                    <ReplyForm
                      chat={chat}
                      onSent={() => {
                        setNotice({ tone: 'success', text: 'Reply sent on WhatsApp.' });
                        reload();
                      }}
                    />
                  ) : (
                    <p className={records.muted}>More than 24 hours since the customer wrote. WhatsApp allows a reply once they write again.</p>
                  )}
                </Card>
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}
