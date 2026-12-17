'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { initials } from '@/lib/auth/permissions';
import { usePhone } from '@/lib/hooks/usePhone';
import { PhoneList, type PhoneRow } from './PhoneList';
import styles from './DataTable.module.css';

export interface Column<T> {
  key: string;
  header: string;
  /** Text reads from the left (default); amounts, counts and row actions line up on the right. */
  align?: 'left' | 'right';
  /** Let long text wrap instead of keeping the cell on one line. */
  wrap?: boolean;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  /** The same row on a phone, where the table becomes a list of compact rows. */
  phone: PhoneRow<T>;
  rows: T[];
  getRowKey: (row: T) => string;
  emptyMessage?: string;
  caption?: string;
  /** Tighter cell padding, for tables inside narrow cards. */
  compact?: boolean;
  /** Show only the first rows, with a "Show all" button under the table. */
  limit?: number;
  /** Rows that are finished or switched off (inactive, cancelled, lost, delivered): faded, so the rest stand out. */
  isFaded?: (row: T) => boolean;
}

function cellClass<T>(col: Column<T>): string {
  return col.align === 'right' ? styles.right : '';
}

/**
 * Generic read-only table. Scrolls sideways on tablets, with a fade at the edge that has more. On phones it is a list
 * of compact rows (see PhoneRow).
 */
export function DataTable<T>({ columns, phone, rows, getRowKey, emptyMessage = 'No records found.', caption, compact = false, limit, isFaded }: DataTableProps<T>) {
  const [all, setAll] = useState(false);
  const shown = limit && !all ? rows.slice(0, limit) : rows;
  const onPhone = usePhone();
  const showAll = limit !== undefined && rows.length > limit && (
    <button type="button" className={styles.showAll} aria-expanded={all} onClick={() => setAll((value) => !value)}>
      {all ? 'Show fewer' : `Show all ${rows.length}`}
    </button>
  );
  if (onPhone && rows.length > 0) {
    return (
      <>
        <PhoneList phone={phone} columns={columns} rows={rows} shown={shown.length} getRowKey={getRowKey} label={caption} isFaded={isFaded} />
        {showAll}
      </>
    );
  }
  return (
    <>
      <div className={styles.wrapper}>
        <table role="table" className={compact ? `${styles.table} ${styles.compact}` : styles.table}>
          {caption && <caption className="visually-hidden">{caption}</caption>}
          <thead role="rowgroup">
            <tr role="row">
              {columns.map((col) => (
                <th key={col.key} role="columnheader" scope="col" className={cellClass(col) || undefined}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {rows.length === 0 ? (
              <tr role="row">
                <td role="cell" colSpan={columns.length} className={styles.empty}>
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              shown.map((row) => (
                <tr role="row" key={getRowKey(row)} className={isFaded?.(row) ? styles.faded : undefined}>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      role="cell"
                      data-label={col.key.startsWith('action') ? undefined : col.header}
                      className={[cellClass(col), col.wrap && styles.wrap].filter(Boolean).join(' ') || undefined}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {showAll}
    </>
  );
}

interface IdentityCellProps {
  primary: ReactNode;
  href?: string;
  /** Its reference, ID or date. */
  secondary?: ReactNode;
  /** An Avatar (people) or a CarIcon (vehicles). */
  icon?: ReactNode;
  /** A small tag after the name, e.g. "You". */
  tag?: string;
}

/**
 * The main identifier of a row (customer, vehicle, employee, user) with its reference or ID as a smaller second line.
 * Use it for the first column of every table. Dark text; the underline says it opens the record.
 */
export function IdentityCell({ primary, href, secondary, icon, tag }: IdentityCellProps) {
  return (
    <span className={styles.identity}>
      {icon && <span className={styles.icon}>{icon}</span>}
      <span className={styles.identityText}>
        <span>
          {href ? (
            <Link href={href} className={styles.main}>
              {primary}
            </Link>
          ) : (
            <span className={styles.main}>{primary}</span>
          )}
          {tag && <span className={styles.tag}>{tag}</span>}
        </span>
        {secondary && <span className={styles.identitySub}>{secondary}</span>}
      </span>
    </span>
  );
}

/** Soft background and its text colour, chosen by name so that a person keeps theirs. */
const TINTS = [
  ['#e3ecff', '#1f4fd1'],
  ['#dcf5ec', '#05603a'],
  ['#fdebd9', '#93370d'],
  ['#f9e4ee', '#9c2460'],
  ['#ebe6fb', '#5336a8'],
] as const;

/** A person's initials. Decorative: the name is beside it (and the letters are not part of the page's text). */
export function Avatar({ name }: { name: string }) {
  const [background, color] = TINTS[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TINTS.length]!;
  return <span className={styles.avatar} style={{ background, color }} data-initials={initials(name)} aria-hidden="true" />;
}

/** A code to read or compare (VIN, engine number, payment reference, record ID), in a fixed-width font. */
export function Code({ children }: { children: ReactNode }) {
  return <span className={styles.code}>{children}</span>;
}
