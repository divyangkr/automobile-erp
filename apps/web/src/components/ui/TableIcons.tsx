import type { ReactNode } from 'react';
import type { ExpenseCategory, FollowUpChannel, RoleKey } from '@erp/shared-types';
import styles from './TableIcons.module.css';

/** Line drawings on a 16 × 16 grid, always beside the word they stand for. */
const ROLE: Record<RoleKey, ReactNode> = {
  // Shield
  admin: <path d="M8 1.8l5 1.8v4c0 3.2-2 5.4-5 6.6-3-1.2-5-3.4-5-6.6v-4zM5.8 7.9l1.6 1.6 2.9-3" />,
  // Price tag
  sales_executive: <path d="M2 2.2h5.3l6.4 6.4a1 1 0 010 1.4l-3.9 3.9a1 1 0 01-1.4 0L2 7.5zM5 5.2v.01" />,
  // Box
  inventory_manager: <path d="M8 1.8l5.7 2.9v6.6L8 14.2l-5.7-2.9V4.7zM2.5 4.9L8 7.7l5.5-2.8M8 7.7v6.2" />,
  // Receipt with a rupee sign
  accounts_executive: <path d="M3 1.8h10v12.4l-1.7-1.2-1.6 1.2L8 13l-1.7 1.2L4.7 13 3 14.2zM5.7 4.4h4.6M5.7 6.4h4.6M6.2 4.4c3.4 0 3.4 4 0 4l2.8 2.4" />,
};

const CHANNEL: Record<FollowUpChannel, ReactNode> = {
  call: <path d="M3.3 2h2.5l1.2 3.2-1.6 1.1c.7 1.7 1.9 2.9 3.6 3.6l1.1-1.6 3.2 1.2v2.5c0 .8-.6 1.4-1.4 1.3C6.6 12.8 2.5 8.7 2 3.4 1.9 2.6 2.5 2 3.3 2z" />,
  // Speech bubble with a handset
  whatsapp: (
    <>
      <path d="M2 14l.9-3.1A6.1 6.1 0 118 14.1a6.1 6.1 0 01-2.9-.8z" />
      <path d="M5.9 5.2c-.8 2.3 2.4 5.6 4.8 4.9l.3-1.2-1.5-.8-.8.7c-.7-.3-1.3-.9-1.6-1.6l.7-.8-.8-1.5z" />
    </>
  ),
  email: <path d="M2.5 3.2h11c.5 0 .8.3.8.8v8c0 .5-.3.8-.8.8h-11c-.5 0-.8-.3-.8-.8V4c0-.5.3-.8.8-.8zM2 4l6 4.7L14 4" />,
  // Showroom
  visit: <path d="M2.8 7v7h10.4V7M1.8 5.8L3.2 2h9.6l1.4 3.8c0 1.6-2.4 1.8-3.1.2-.6 1.6-2.5 1.6-3.1 0-.6 1.6-2.5 1.6-3.1 0-.7 1.6-3.1 1.4-3.1-.2zM6.3 14v-3.8h3.4V14" />,
};

function WithIcon({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className={styles.withIcon}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {icon}
      </svg>
      <span>{children}</span>
    </span>
  );
}

/** A role's name after its icon. */
export function RoleName({ role, children }: { role: RoleKey; children: ReactNode }) {
  return <WithIcon icon={ROLE[role]}>{children}</WithIcon>;
}

/** What a follow-up is about, after the icon of its channel (call, WhatsApp, email, visit). */
export function ChannelName({ channel, children }: { channel: FollowUpChannel; children: ReactNode }) {
  return <WithIcon icon={CHANNEL[channel]}>{children}</WithIcon>;
}

/** Soft tile background and its line colour. */
const TINT = {
  pink: ['#fbe4ee', '#a81c5c'],
  orange: ['#ffe9d5', '#b54708'],
  blue: ['#dbe8ff', '#1f4fd1'],
  yellow: ['#fdf3c4', '#8a5a00'],
  green: ['#d9f6e4', '#067647'],
  violet: ['#ebe6fb', '#5336a8'],
  grey: ['#eef0f4', '#475467'],
} as const;

const CATEGORY: Record<ExpenseCategory, { tint: keyof typeof TINT; icon: ReactNode }> = {
  // Building
  rent: { tint: 'orange', icon: <path d="M2.8 14V5L8 1.8 13.2 5v9M1.8 14h12.4M6 14V8.5h4V14" /> },
  // People
  salaries: { tint: 'blue', icon: <path d="M6 7.3a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2zM1.3 13.8c0-2.5 1.9-4 4.7-4s4.7 1.5 4.7 4M10.6 2.3a2.6 2.6 0 010 4.8M12.3 10.1c1.5.5 2.4 1.8 2.4 3.7" /> },
  // Bolt
  utilities: { tint: 'yellow', icon: <path d="M9 1.5L2.5 9.3H7.5L7 14.5 13.5 6.7H8.5z" /> },
  // Loudspeaker
  marketing: { tint: 'pink', icon: <path d="M2 6.2v3.6h2.4L8 12.8V3.2L4.4 6.2zM10.3 6.2c1 1 1 2.6 0 3.6M12.3 4.2c2.2 2.1 2.2 5.5 0 7.6" /> },
  // Spanner
  maintenance: { tint: 'green', icon: <path d="M13.8 4.3l-2.3 2.2-1.9-.3-.3-1.9 2.2-2.2a4 4 0 00-5 5.2L2 11.8a1.5 1.5 0 002.2 2.2l4.5-4.5a4 4 0 005.1-5.2z" /> },
  // Lorry
  transport: { tint: 'violet', icon: <path d="M1.3 3.5h8v8h-8zM9.3 6.2h2.9l2.5 2.6v2.7H9.3M4.3 13.3a1.3 1.3 0 100-2.6 1.3 1.3 0 000 2.6zM11.8 13.3a1.3 1.3 0 100-2.6 1.3 1.3 0 000 2.6z" /> },
  // Pen
  office: { tint: 'grey', icon: <path d="M2.2 13.8l.7-3L10.6 3.1a1.4 1.4 0 012 0l.3.3a1.4 1.4 0 010 2L5.2 13.1zM8.5 13.8h5.3" /> },
  // Receipt
  other: { tint: 'grey', icon: <path d="M3.3 1.8h9.4v12.4l-1.6-1.2-1.5 1.2L8 13l-1.6 1.2L4.9 13l-1.6 1.2zM5.7 5h4.6M5.7 8h4.6" /> },
};

/** A tinted square with a line drawing, at the left of a phone row. Decorative: the row says the same in words. */
function Tile({ tint, children }: { tint: keyof typeof TINT; children: ReactNode }) {
  const [background, color] = TINT[tint];
  return (
    <span className={styles.tile} style={{ background, color }}>
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {children}
      </svg>
    </span>
  );
}

export function CategoryTile({ category }: { category: ExpenseCategory }) {
  return <Tile tint={CATEGORY[category].tint}>{CATEGORY[category].icon}</Tile>;
}

/** A follow-up's channel; red when it is late. */
export function ChannelTile({ channel, late = false }: { channel: FollowUpChannel; late?: boolean }) {
  return <Tile tint={late ? 'pink' : 'blue'}>{CHANNEL[channel]}</Tile>;
}

/** The people of a department. */
export function TeamTile() {
  return <Tile tint="blue">{CATEGORY.salaries.icon}</Tile>;
}

/** Records that a role can open. */
export function RecordsTile() {
  return <Tile tint="grey">{ROLE.admin}</Tile>;
}

/** A day in a list of dates. */
export function DayTile() {
  return (
    <Tile tint="grey">
      <path d="M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 1.8v3M10.5 1.8v3" />
    </Tile>
  );
}

/** Money received. */
export function MoneyTile() {
  return (
    <Tile tint="green">
      <path d="M4.5 3h7M4.5 6h7M4.5 3h1.7c4 0 4 6 0 6H4.5l5.3 4.3" />
    </Tile>
  );
}
