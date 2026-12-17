'use client';

import { Children, cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from 'react';
import { usePhone } from '@/lib/hooks/usePhone';
import { Button } from './Button';
import { Modal } from './Modal';
import records from './Records.module.css';

interface FilterBarProps {
  children: ReactNode;
  /** A filter is in use: "Clear filters" shows at the end of the bar. */
  active: boolean;
  onClear: () => void;
  /** Phones: what is searched, for a short "Search leads". */
  what: string;
  /** The value that a filter opens on (e.g. "Active"), which does not count as filtering. */
  usual?: string;
}

type FieldProps = { value?: string; type?: string; placeholder?: string };

/** A list's filters on one line. On phones: the first field (usually Search) and a button that opens the rest in a sheet. */
export function FilterBar({ children, active, onClear, what, usual }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const phone = usePhone();

  if (!phone) {
    return (
      <div className={records.filters} role="search">
        {children}
        {active && (
          <Button size="sm" variant="ghost" onClick={onClear} className={records.clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
    );
  }

  const [first, ...rest] = Children.toArray(children).filter((child): child is ReactElement<FieldProps> => isValidElement(child));
  const values = rest.map((field) => field.props.value ?? '');
  const filtering = values.some((value) => value !== '' && value !== usual) || (usual !== undefined && !values.includes(usual));
  return (
    <div className={records.phoneFilters} role="search">
      {first?.props.type === 'search' ? cloneElement(first, { placeholder: `Search ${what}` }) : first}
      {rest.length > 0 && (
        <button type="button" className={records.filterButton} aria-label={filtering ? 'Filters (on)' : 'Filters'} aria-haspopup="dialog" data-on={filtering} onClick={() => setOpen(true)}>
          <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d="M3 5.5H17M6 10H14M9 14.5H11" />
          </svg>
        </button>
      )}
      {open && (
        <Modal sheet title="Filters" onClose={() => setOpen(false)}>
          <div className={records.filterSheet}>{rest}</div>
          <div className={records.sheetActions}>
            <Button variant="secondary" onClick={onClear} disabled={!active}>
              Clear filters
            </Button>
            <Button onClick={() => setOpen(false)}>Show {what}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
