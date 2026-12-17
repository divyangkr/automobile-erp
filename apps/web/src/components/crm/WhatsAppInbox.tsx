'use client';

import type { WhatsAppConversationSummary } from '@erp/shared-types';
import { useEffect } from 'react';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { CardTabs, useOpenTab } from '@/components/ui/CardTabs';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import type { PhoneRow } from '@/components/ui/PhoneList';
import { TableCard } from '@/components/ui/TableCard';
import { listWhatsAppChats } from '@/lib/api/whatsapp';
import { CHAT_STATE, chatName, chatState, chatTime, FROM_LABEL, whatsAppNumber } from '@/lib/crm/whatsapp';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from '@/components/ui/Records.module.css';

const TABS = [
  { key: 'reply', label: 'Needs reply', empty: 'No chats waiting for a reply' },
  { key: 'open', label: 'Open', empty: 'No open chats' },
  { key: 'all', label: 'All', empty: 'No WhatsApp chats yet' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const inTab = (rows: WhatsAppConversationSummary[], tab: Tab) =>
  tab === 'all' ? rows : rows.filter((c) => (tab === 'reply' ? c.needsReply : c.status === 'active'));

const href = (c: WhatsAppConversationSummary) => `/crm/whatsapp/${encodeURIComponent(c.id)}`;

/** Refreshes every 15 seconds so new messages show up. */
const REFRESH_MS = 15_000;

function LastMessage({ chat }: { chat: WhatsAppConversationSummary }) {
  if (!chat.lastMessage) return <span className={styles.muted}>—</span>;
  return (
    <span>
      <span className={styles.muted}>{FROM_LABEL[chat.lastMessage.from]}: </span>
      {chat.lastMessage.text.length > 120 ? `${chat.lastMessage.text.slice(0, 119)}…` : chat.lastMessage.text}
    </span>
  );
}

/** WhatsApp chats with customers and enquiries: the AI answers, staff read, reply and take over. */
export function WhatsAppInbox() {
  const { state, reload } = useApiQuery((signal) => listWhatsAppChats(signal), [], { keepData: true });
  const tabs = TABS.map((t) => ({ key: t.key, label: t.label, count: state.status === 'success' ? inTab(state.data, t.key).length : undefined }));
  const waiting = state.status === 'success' && state.data.some((c) => c.needsReply);
  const [tab = waiting ? 'reply' : 'open', setTab] = useOpenTab<Tab>(tabs);

  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const status = (c: WhatsAppConversationSummary) => <Badge tone={CHAT_STATE[chatState(c)].tone}>{CHAT_STATE[chatState(c)].label}</Badge>;
  const columns: Column<WhatsAppConversationSummary>[] = [
    { key: 'contact', header: 'Contact', render: (c) => <IdentityCell primary={chatName(c)} href={href(c)} secondary={c.contactName ? whatsAppNumber(c.contact) : 'Not in CRM'} /> },
    { key: 'last', header: 'Last message', wrap: true, render: (c) => <LastMessage chat={c} /> },
    { key: 'when', header: 'When', render: (c) => chatTime(c.lastMessage?.at ?? c.lastActivityAt) },
    { key: 'status', header: 'Status', render: status },
  ];
  const phone: PhoneRow<WhatsAppConversationSummary> = {
    title: chatName,
    detail: (c) => (c.lastMessage ? `${FROM_LABEL[c.lastMessage.from]}: ${c.lastMessage.text}` : undefined),
    value: status,
    note: (c) => chatTime(c.lastMessage?.at ?? c.lastActivityAt),
    late: (c) => c.needsReply,
    href,
  };

  return (
    <TableCard
      page
      title="WhatsApp"
      count={state.status === 'success' ? state.data.length : undefined}
      one="chat"
      filters={<CardTabs label="Show" tabs={tabs} value={tab} onChange={setTab} />}
    >
      <AsyncContent
        state={state}
        onRetry={reload}
        loadingLabel="Loading chats…"
        isEmpty={(rows) => inTab(rows, tab).length === 0}
        empty={<EmptyState art="people" title={TABS.find((t) => t.key === tab)!.empty} />}
      >
        {(rows) => <DataTable key={tab} columns={columns} phone={phone} rows={inTab(rows, tab)} getRowKey={(c) => c.id} caption="WhatsApp chats" limit={25} isFaded={(c) => c.status !== 'active'} />}
      </AsyncContent>
    </TableCard>
  );
}
