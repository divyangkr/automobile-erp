'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button, ButtonLink } from './Button';
import type { Column } from './DataTable';
import { Modal } from './Modal';
import type { RowMenuItem } from './RowMenu';
import styles from './PhoneList.module.css';

export type PhoneAction = (Omit<RowMenuItem, 'onSelect'> & { onSelect: () => void; primary?: boolean }) | { label: string; href: string };

/** How a table's row looks on a phone: icon, main item with one line under it, key figure on the right. */
export interface PhoneRow<T> {
  /** An Avatar, a CarIcon or a tile icon. */
  icon?: (row: T) => ReactNode;
  title: (row: T) => ReactNode;
  /** One line of supporting detail; cut off with "…" when it is too long. */
  detail?: (row: T) => ReactNode;
  /** The key figure: an amount, a status or a date. */
  value?: (row: T) => ReactNode;
  /** A small line under the key figure. */
  note?: (row: T) => ReactNode;
  /** Late or wrong: a red edge, so it is found at a glance. */
  late?: (row: T) => boolean;
  /** The record the row opens. Without it, a tap opens a sheet with every column of the table and the row's actions. */
  href?: (row: T) => string | undefined;
  actions?: (row: T) => (PhoneAction | false | null | undefined)[];
  /** Fields under the row (the attendance register). The row itself then opens nothing. */
  controls?: (row: T) => ReactNode;
  /** The heading of the row's group, e.g. its month or day. */
  group?: (row: T) => string;
  /** The group's total or count, at the right of its heading. */
  groupNote?: (rows: T[]) => string;
}

interface PhoneListProps<T> {
  phone: PhoneRow<T>;
  columns: Column<T>[];
  /** Every row, for the totals; only the first `shown` are drawn. */
  rows: T[];
  shown: number;
  getRowKey: (row: T) => string;
  label?: string;
  isFaded?: (row: T) => boolean;
}

/** A table as a phone shows it: compact rows, grouped by month or day when the list is dated. */
export function PhoneList<T>({ phone, columns, rows, shown, getRowKey, label, isFaded }: PhoneListProps<T>) {
  const [openKey, setOpenKey] = useState<string>();
  const open = openKey === undefined ? undefined : rows.find((row) => getRowKey(row) === openKey);

  const visible = new Set(rows.slice(0, shown));
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = phone.group?.(row) ?? '';
    const group = groups.get(name);
    if (group) group.push(row);
    else groups.set(name, [row]);
  }

  const item = (row: T) => {
    const href = phone.href?.(row);
    const detail = phone.detail?.(row);
    const value = phone.value?.(row);
    const note = phone.note?.(row);
    const body = (
      <>
        {phone.icon && <span className={styles.icon}>{phone.icon(row)}</span>}
        <span className={styles.text}>
          <span className={styles.title}>{phone.title(row)}</span>
          {detail && <span className={styles.detail}>{detail}</span>}
        </span>
        {(value || note) && (
          <span className={styles.side}>
            {value && <span className={styles.value}>{value}</span>}
            {note && <span className={styles.note}>{note}</span>}
          </span>
        )}
      </>
    );
    const key = getRowKey(row);
    return (
      <li key={key} data-row className={[styles.item, isFaded?.(row) && styles.faded, phone.late?.(row) && styles.late].filter(Boolean).join(' ')}>
        {href ? (
          <Link href={href} className={styles.row}>
            {body}
          </Link>
        ) : phone.controls ? (
          <>
            <div className={styles.row}>{body}</div>
            <div className={styles.controls}>{phone.controls(row)}</div>
          </>
        ) : (
          <button type="button" className={styles.row} aria-haspopup="dialog" onClick={() => setOpenKey(key)}>
            {body}
          </button>
        )}
      </li>
    );
  };

  return (
    <>
      {[...groups].map(([name, group]) => {
        const drawn = group.filter((row) => visible.has(row));
        if (drawn.length === 0) return null;
        return (
          <section key={name} className={styles.group} aria-label={name || label}>
            {name && (
              <h3 className={styles.groupHead}>
                <span>{name}</span>
                {phone.groupNote && <span>{phone.groupNote(group)}</span>}
              </h3>
            )}
            <ul className={styles.list}>{drawn.map(item)}</ul>
          </section>
        );
      })}
      {open && <RowSheet phone={phone} columns={columns} row={open} onClose={() => setOpenKey(undefined)} />}
    </>
  );
}

/** Everything the table shows about one row, and what can be done with it. */
function RowSheet<T>({ phone, columns, row, onClose }: { phone: PhoneRow<T>; columns: Column<T>[]; row: T; onClose: () => void }) {
  const actions = (phone.actions?.(row) ?? []).filter(Boolean) as PhoneAction[];
  const facts = columns.filter((c) => !c.key.startsWith('action'));
  return (
    <Modal sheet title={phone.title(row)} onClose={onClose}>
      <dl className={styles.facts}>
        {facts.map((c) => (
          <div key={c.key}>
            <dt>{c.header}</dt>
            <dd data-row>{c.render(row)}</dd>
          </div>
        ))}
      </dl>
      {actions.length > 0 && (
        <div className={styles.actions}>
          {actions.map((a) =>
            'href' in a ? (
              <ButtonLink key={a.label} href={a.href} variant="secondary">
                {a.label}
              </ButtonLink>
            ) : (
              <Button
                key={a.label}
                variant={a.danger ? 'danger' : a.primary ? 'primary' : 'secondary'}
                aria-label={a.ariaLabel}
                onClick={() => {
                  onClose();
                  a.onSelect();
                }}
              >
                {a.label}
              </Button>
            ),
          )}
        </div>
      )}
    </Modal>
  );
}
