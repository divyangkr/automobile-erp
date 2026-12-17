'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { AppNotification, NotificationType } from '@erp/shared-types';
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '@/lib/api/notifications';
import { formatShortDate, formatTime } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from './NotificationBell.module.css';

/** How often the bell checks for new notifications. */
const REFRESH_MS = 60_000;
const PANEL_WIDTH = 360;

const indiaDay = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** "Just now", "5 min ago", "3 h ago" today; then "Yesterday, 4:10 pm" or "12 Dec, 4:10 pm". */
function when(iso: string): string {
  const date = new Date(iso);
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const day = indiaDay(date);
  if (day === indiaDay(new Date())) return `${Math.floor(minutes / 60)} h ago`;
  const time = formatTime(date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }));
  const yesterday = indiaDay(new Date(Date.now() - 86_400_000));
  return `${day === yesterday ? 'Yesterday' : formatShortDate(day)}, ${time}`;
}

/** Icon and tone per type: waiting (amber clock), work to do (primary car), done (green tick). */
const KIND: Record<NotificationType, { tone: string; icon: React.ReactNode }> = {
  allocation_pending: { tone: 'wait', icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
  allocation_needed: { tone: 'todo', icon: <><path d="M5 17h14v-5l-2-5H7l-2 5z" /><circle cx="8" cy="17" r="1.5" /><circle cx="16" cy="17" r="1.5" /></> },
  vehicle_allocated: { tone: 'done', icon: <path d="M5 12.5l4.5 4.5L19 7.5" /> },
};

/** Bell with the signed-in user's notifications. `dark` is for the Sidebar. */
export function NotificationBell({ dark = false }: { dark?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<CSSProperties>();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { state, reload } = useApiQuery(listNotifications, [pathname], { keepData: true });

  useEffect(() => {
    const timer = window.setInterval(reload, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // The panel floats under the bell and stays on screen.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const width = Math.min(PANEL_WIDTH, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setPosition({ top: rect.bottom + 6, left, width });
  }, [open]);

  const items = state.status === 'success' ? state.data : [];
  const unread = items.filter((n) => !n.readAt).length;

  const openItem = (n: AppNotification) => {
    setOpen(false);
    if (!n.readAt) void markNotificationRead(n.id).then(reload, () => undefined);
    router.push(n.link);
  };

  const readAll = () => {
    void markAllNotificationsRead().then(reload, () => undefined);
  };

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`${styles.bell} ${dark ? styles.dark : ''}`}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => {
          if (!open) reload();
          setOpen((value) => !value);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className={styles.badge}>{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className={styles.panel} style={position} role="dialog" aria-label="Notifications">
          <div className={styles.head}>
            <p className={styles.heading}>Notifications</p>
            {unread > 0 && (
              <button type="button" className={styles.readAll} onClick={readAll}>
                Mark all read
              </button>
            )}
          </div>
          {state.status === 'loading' && <p className={styles.note}>Loading…</p>}
          {state.status === 'error' && <p className={styles.error}>{state.message}</p>}
          {state.status === 'success' && items.length === 0 && <p className={styles.note}>No notifications yet. Booking and allocation updates appear here.</p>}
          {items.length > 0 && (
            <ul className={styles.list}>
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`${styles.item} ${n.readAt ? '' : styles.unread}`} onClick={() => openItem(n)}>
                    <span className={`${styles.icon} ${styles[KIND[n.type]?.tone ?? 'todo']}`} aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        {KIND[n.type]?.icon}
                      </svg>
                    </span>
                    <span className={styles.text}>
                      <span className={styles.title}>{n.title}</span>
                      <span className={styles.detail}>{n.detail}</span>
                      <span className={styles.time}>
                        {when(n.createdAt)}
                        {!n.readAt && <span className={styles.newTag}>New</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
