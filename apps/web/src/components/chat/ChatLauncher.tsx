'use client';

import { Fragment, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { AnswerProgress, ConversationMessage, Permission } from '@erp/shared-types';
import { endConversation, getConversation, listConversations, sendMessage, startConversation } from '@/lib/api/ai';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { ProposalCard } from './ProposalCard';
import { tabHasTasks, TasksView, TodayTasks } from './TodayTasks';
import { FormattedText } from './FormattedText';
import styles from './ChatLauncher.module.css';

/*
 * A small chat panel opened from a floating button (phones: a button in the top bar, so nothing covers the page). Each tab is a conversation with one of the API's assistants, which
 * can look up records, and prepare a lead or quotation that is saved only when the user confirms its card. The API keeps the conversations, so an open one comes back after a reload.
 */

type UseCaseKey = 'sales' | 'finance' | 'admin';

interface UseCase {
  key: UseCaseKey;
  label: string;
  /** The assistant that answers (apps/api, modules/ai/agents). */
  agentId: string;
  /** What that assistant requires; the API checks again. */
  permissions: Permission[];
  intro: string;
  /** Example questions, grouped under headings that open one at a time. */
  suggestions: { group: string; questions: string[] }[];
}

const USE_CASES: UseCase[] = [
  {
    key: 'sales',
    label: 'Sales',
    agentId: 'sales',
    permissions: ['leads:read', 'bookings:read'],
    intro: 'Customers, leads, bookings, stock and RTO.',
    suggestions: [
      { group: 'Leads and quotations', questions: ['Add a new lead', 'Send a quotation', 'Follow up with a customer on WhatsApp'] },
      { group: 'Bookings and stock', questions: ['Which bookings are waiting for a car?', 'Which sedans are in stock?'] },
      { group: 'Registration', questions: ['Which registrations are missing documents?'] },
    ],
  },
  {
    key: 'finance',
    label: 'Finance',
    agentId: 'finance',
    permissions: ['invoices:read'],
    intro: 'Invoices, collections, expenses and GST.',
    suggestions: [
      { group: 'Money in', questions: ['Which invoices still have a balance?', 'How much did we collect this month?'] },
      { group: 'Money out', questions: ['What did we spend this month?'] },
    ],
  },
  {
    key: 'admin',
    label: 'Admin',
    agentId: 'management',
    permissions: ['users:read', 'employees:read'],
    intro: 'Sales, money, stock and staff, across the dealership.',
    suggestions: [
      { group: 'Performance', questions: ['How are we doing this month?', 'Who has delivered the most cars this month?'] },
      { group: 'Team', questions: ['Who is on leave today?'] },
    ],
  },
];

/** A message on the panel. Everything stays on it until "New chat", also what the API's open conversation does not hold. */
interface ShownMessage extends Pick<ConversationMessage, 'id' | 'role' | 'text' | 'proposal'> {
  /** The question got no answer. */
  failed?: boolean;
  /** The first message of a new conversation that followed an ended one: the assistant no longer knows what is above. */
  restarted?: boolean;
}

interface Thread {
  /** The open conversation in the API, once there is one. */
  conversationId?: string;
  messages: ShownMessage[];
  /** The question being answered, or the one that failed (with `error`). */
  question?: string;
  error?: string;
  /** The answer so far: its text, or what the assistant is checking before it writes. */
  live?: { text: string; status?: string };
}

const EMPTY: Thread = { messages: [] };

const CHECKING = 'Checking…';
/** Shown while the assistant uses a tool (apps/api, modules/ai/tools). Others show "Checking…". */
const TOOL_STATUS: Record<string, string> = {
  find_customer: 'Checking customers…',
  find_lead: 'Checking leads…',
  add_lead: 'Preparing the lead…',
  find_booking: 'Checking bookings…',
  draft_quotation: 'Preparing the quotation…',
  schedule_follow_up: 'Preparing the follow-up…',
  send_whatsapp: 'Writing the message…',
  create_booking: 'Preparing the booking…',
  allocate_vehicle: 'Finding a car…',
  mark_delivered: 'Preparing the handover…',
  issue_invoice: 'Preparing the invoice…',
  record_payment: 'Preparing the payment…',
  find_registration: 'Checking registrations…',
  update_registration: 'Preparing the registration step…',
  check_stock: 'Checking stock…',
  find_invoice: 'Checking invoices…',
  outstanding_summary: 'Checking balances…',
  dashboard_summary: 'Checking the key figures…',
  sales_report: 'Checking sales…',
  finance_report: 'Checking finance…',
  team_summary: 'Checking the team…',
};

/** Text before a lookup was not the answer, so a lookup clears it. */
const withProgress = (thread: Thread, p: AnswerProgress): Thread => ({
  ...thread,
  live: p.type === 'text' ? { text: (thread.live?.text ?? '') + p.text } : { text: '', status: TOOL_STATUS[p.tools[0]] },
});

/** The API closes an earlier card when the assistant prepares another. */
const withoutPending = (m: ShownMessage): ShownMessage => (m.proposal?.status === 'pending' ? { ...m, proposal: { ...m.proposal, status: 'replaced' as const } } : m);

/** Messages of an ended conversation: kept to read; an open card can no longer be confirmed. Message ids repeat between conversations, so these get their own. */
const asEarlier = (m: ShownMessage, conversationId: string): ShownMessage => ({
  ...m,
  id: `${conversationId}-${m.id}`,
  ...(m.proposal?.status === 'pending' ? { proposal: { ...m.proposal, status: 'cancelled' as const } } : {}),
});

/** Sends in the open conversation, or starts a new one when it has ended, expired or gone. `restarted` says so. */
async function ask(agentId: string, conversationId: string | undefined, question: string, onProgress: (p: AnswerProgress) => void) {
  if (conversationId) {
    try {
      return { turn: await sendMessage(conversationId, question, onProgress), restarted: false };
    } catch (error) {
      if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 409)) throw error;
      // 409 also means "still answering": then the conversation is still active.
      if (error.status === 409 && (await getConversation(conversationId)).status === 'active') throw error;
    }
  }
  return { turn: await startConversation(agentId, question, onProgress), restarted: true };
}

/** The chat button for the signed-in user; switching user starts afresh. */
export function ChatLauncher({ inBar = false }: { inBar?: boolean }) {
  const { user } = useAuth();
  return user ? <Chat key={user.id} inBar={inBar} /> : null;
}

function Chat({ inBar }: { inBar: boolean }) {
  const { can } = useAuth();
  const available = USE_CASES.filter((u) => u.permissions.every((p) => can(p)));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<UseCaseKey | undefined>(available[0]?.key);
  const [threads, setThreads] = useState<Partial<Record<UseCaseKey, Thread>>>({});
  const [draft, setDraft] = useState('');
  /** The tasks are shown instead of the messages. */
  const [tasksOpen, setTasksOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** Keeps the newest text in view, unless the user scrolled up to read. */
  const follow = useRef(true);
  const launcher = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const useCase = available.find((u) => u.key === active) ?? available[0];
  const loaded = useCase && threads[useCase.key];
  const { messages, conversationId, question, error, live } = loaded ?? EMPTY;
  const waiting = question !== undefined && error === undefined;
  const busy = !loaded || waiting;

  // The first time a tab is shown, bring back its open conversation.
  const loadKey = open && !loaded ? useCase?.key : undefined;
  useEffect(() => {
    const target = USE_CASES.find((u) => u.key === loadKey);
    if (!target) return;
    const controller = new AbortController();
    const show = (thread: Thread) => {
      if (!controller.signal.aborted) setThreads((previous) => ({ ...previous, [target.key]: thread }));
    };
    listConversations(controller.signal)
      .then(async (all) => {
        const current = all.find((c) => c.agentId === target.agentId && c.status === 'active');
        show(current ? { conversationId: current.id, messages: (await getConversation(current.id, controller.signal)).messages } : EMPTY);
      })
      .catch(() => show(EMPTY)); // start empty; sending reports any problem
    return () => controller.abort();
  }, [loadKey]);

  useEffect(() => {
    follow.current = true;
    if (open) input.current?.focus();
  }, [open, useCase?.key]);

  useEffect(() => {
    if (follow.current && !tasksOpen) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, question, error, live, open, tasksOpen, useCase?.key]);

  if (!useCase) return null;
  const hasTasks = tabHasTasks(useCase.key);
  const showTasks = tasksOpen && hasTasks;

  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };

  const send = async (text: string, retry = false) => {
    const asked = text.trim();
    if (!asked || busy) return;
    const { key, agentId } = useCase;
    // A question that failed stays on the panel when another is asked instead of trying it again.
    const shown: ShownMessage[] =
      question !== undefined && !retry ? [...messages, { id: `failed-${messages.length}`, role: 'user', text: question, failed: true }] : messages;
    setThreads((previous) => ({ ...previous, [key]: { conversationId, messages: shown, question: asked } }));
    setDraft('');
    setTasksOpen(false);
    follow.current = true;
    const onProgress = (p: AnswerProgress) => setThreads((previous) => ({ ...previous, [key]: withProgress(previous[key] ?? EMPTY, p) }));
    try {
      const { turn, restarted } = await ask(agentId, conversationId, asked, onProgress);
      const { conversation, reply } = turn;
      setThreads((previous) => ({
        ...previous,
        [key]: {
          conversationId: conversation.id,
          messages: [
            ...(restarted && conversationId ? shown.map((m) => asEarlier(m, conversationId)) : reply?.proposal ? shown.map(withoutPending) : shown),
            { id: `${reply?.id}-question`, role: 'user', text: asked, restarted: restarted && conversationId !== undefined },
            ...(reply ? [reply] : []),
          ],
        },
      }));
    } catch (failure) {
      setThreads((previous) => ({ ...previous, [key]: { conversationId, messages: shown, question: asked, error: errorMessage(failure) } }));
    }
  };

  const decided = (message: ConversationMessage) => {
    const { key } = useCase;
    setThreads((previous) => {
      const thread = previous[key];
      return thread ? { ...previous, [key]: { ...thread, messages: thread.messages.map((m) => (m.id === message.id ? message : m)) } } : previous;
    });
  };

  const startAfresh = () => {
    setThreads((previous) => ({ ...previous, [useCase.key]: EMPTY }));
    input.current?.focus();
    // If this fails it expires on its own.
    if (conversationId) endConversation(conversationId).catch(() => undefined);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const closing = open && !inBar; // on phones the panel covers the button and has its own close
  return (
    <>
      {open && createPortal(
        <section
          className={styles.panel}
          role="dialog"
          aria-labelledby={titleId}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
        >
          <header className={styles.header}>
            <div>
              <h2 id={titleId} className={styles.title}>
                Assistant
              </h2>
              <p className={styles.status}>AI can be wrong. Check first.</p>
            </div>
            <div className={styles.headerActions}>
              {hasTasks && (
                <button type="button" className={styles.newChat} onClick={() => setTasksOpen(!showTasks)}>
                  {showTasks ? 'Back to chat' : 'Tasks'}
                </button>
              )}
              {messages.length > 0 && !showTasks && (
                <button type="button" className={styles.newChat} onClick={startAfresh} disabled={waiting}>
                  New chat
                </button>
              )}
              <button type="button" className={styles.iconButton} onClick={close} aria-label="Close chat">
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </header>

          {available.length > 1 && (
            <div className={styles.tabs} role="tablist" aria-label="Topic">
              {available.map((u) => (
                <button
                  key={u.key}
                  type="button"
                  role="tab"
                  aria-selected={u.key === useCase.key}
                  className={`${styles.tab} ${u.key === useCase.key ? styles.tabActive : ''}`}
                  onClick={() => setActive(u.key)}
                >
                  {u.label}
                </button>
              ))}
            </div>
          )}

          <div
            className={styles.messages}
            ref={list}
            aria-live="polite"
            aria-busy={waiting}
            onScroll={({ currentTarget: e }) => {
              follow.current = e.scrollHeight - e.scrollTop - e.clientHeight < 40;
            }}
          >
            {showTasks ? (
              <TasksView key={useCase.key} tab={useCase.key} disabled={busy} onAsk={(prompt) => void send(prompt)} />
            ) : !loaded ? (
              <p className={styles.emptyText}>Loading…</p>
            ) : messages.length === 0 && question === undefined ? (
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>{useCase.label} assistant</p>
                <p className={styles.emptyText}>{useCase.intro}</p>
                <div className={styles.suggestions}>
                  <TodayTasks tab={useCase.key} onAsk={(prompt) => void send(prompt)} />
                  {useCase.suggestions.map(({ group, questions }) => (
                    // The shared name lets only one be open at a time.
                    <details key={`${useCase.key}-${group}`} name="chat-suggestions" className={styles.suggestionGroup}>
                      <summary>{group}</summary>
                      {questions.map((s) => (
                        <button key={s} type="button" onClick={() => void send(s)}>
                          {s}
                        </button>
                      ))}
                    </details>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((m) => (
                  <Fragment key={m.id}>
                    {m.restarted && <p className={styles.divider}>New conversation. The assistant no longer remembers the messages above.</p>}
                    <Bubble role={m.role} text={m.text} />
                    {m.failed && <p className={styles.unanswered}>Not answered</p>}
                    {m.proposal && conversationId && (
                      <ProposalCard conversationId={conversationId} messageId={m.id} proposal={m.proposal} enabled={!waiting} onDecided={decided} onOpen={close} />
                    )}
                  </Fragment>
                ))}
                {question !== undefined && <Bubble role="user" text={question} />}
                {waiting && (live?.text ? <Bubble role="assistant" text={live.text} /> : <p className={`${styles.message} ${styles.theirs}`}>{live?.status ?? CHECKING}</p>)}
                {question !== undefined && error && (
                  <div className={styles.failed} role="alert">
                    <p>{error}</p>
                    <button type="button" className={styles.newChat} onClick={() => void send(question, true)}>
                      Try again
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <form className={styles.composer} onSubmit={submit}>
            <input
              ref={input}
              className={styles.input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Ask about ${useCase.label.toLowerCase()}…`}
              aria-label="Message"
              maxLength={1000}
              autoComplete="off"
            />
            <button type="submit" className={styles.send} disabled={!draft.trim() || busy} aria-label="Send">
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path d="M3 10h12M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </form>
        </section>,
        document.body,
      )}

      <button
        ref={launcher}
        type="button"
        className={inBar ? styles.barButton : `${styles.launcher} ${open ? styles.launcherOpen : ''}`}
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={closing ? 'Close chat' : 'Open chat'}
        aria-expanded={open}
      >
        {closing ? (
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
            <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width={inBar ? 18 : 22} height={inBar ? 18 : 22} aria-hidden="true">
            <path
              d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path d="M8.5 9h7M8.5 12h4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        )}
      </button>
    </>
  );
}

function Bubble({ role, text }: { role: 'user' | 'assistant'; text: string }) {
  if (role === 'assistant') {
    return (
      <div className={`${styles.message} ${styles.theirs}`}>
        <span className="visually-hidden">Assistant: </span>
        <FormattedText text={text} />
      </div>
    );
  }
  return (
    <p className={`${styles.message} ${styles.mine}`}>
      <span className="visually-hidden">You: </span>
      {text}
    </p>
  );
}
