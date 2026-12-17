'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { DateRange } from '@erp/shared-types';
import { localToday, presetRange, RANGE_PRESETS, type RangePreset } from '@/lib/dashboard/date-range';
import { formatDateRange, formatShortDate } from '@/lib/format';
import styles from './PeriodSwitch.module.css';

interface PeriodSwitchProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  /** Starting choice; this month by default. */
  initial?: RangePreset;
}

/**
 * The one period picker, always at the right of the page header: a dropdown of Today / This week / This month /
 * Custom dates. The menu and its dates open over the page, so nothing moves.
 * Wide screens show the active range beside the page title; phones show it in the button.
 * Calls onChange only with a valid range.
 */
export function PeriodSwitch({ value, onChange, initial = 'this_month' }: PeriodSwitchProps) {
  const id = useId();
  const [preset, setPreset] = useState<RangePreset>(initial);
  const [draft, setDraft] = useState<DateRange>(value);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const today = localToday();
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function toggle() {
    setDraft(value);
    setOpen(!open);
  }

  function selectPreset(next: RangePreset) {
    setPreset(next);
    if (next === 'custom') return;
    setOpen(false);
    triggerRef.current?.focus();
    onChange(presetRange(next));
  }

  function onMenuKey(event: ReactKeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const now = items.indexOf(document.activeElement as HTMLElement);
    items[(now + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }

  function updateDraft(field: keyof DateRange, date: string) {
    const next = { ...draft, [field]: date };
    setDraft(next);
    if (next.from && next.to && next.from <= next.to) onChange(next);
  }

  return (
    <div className={styles.root} ref={rootRef} role="group" aria-label="Period">
      <button ref={triggerRef} type="button" className={styles.trigger} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
          <rect x="2" y="3" width="12" height="11" rx="1.5" />
          <path d="M2 6.5H14M5.25 1.5V4M10.75 1.5V4" />
        </svg>
        {RANGE_PRESETS.find((p) => p.value === preset)?.label}
        <span className={styles.range}>{formatDateRange(value.from, value.to)}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className={styles.chevron}>
          <path d="M3 4.5 6 7.5 9 4.5" />
        </svg>
      </button>

      {open && (
        <div className={styles.popover}>
          <div ref={menuRef} role="menu" aria-label="Period" className={styles.menu} onKeyDown={onMenuKey}>
            {RANGE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                role="menuitemradio"
                aria-label={p.label}
                aria-checked={preset === p.value}
                className={styles.item}
                onClick={() => selectPreset(p.value)}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2.5 7.5 5.5 10.5 11.5 4" />
                </svg>
                {p.label}
                {p.value !== 'custom' && <span className={styles.dates}>{presetDates(p.value)}</span>}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className={styles.custom} role="group" aria-label="Custom dates">
              <label className={styles.field}>
                <span className={styles.label}>From</span>
                <input
                  type="date"
                  className={styles.control}
                  value={draft.from}
                  max={today}
                  required
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? `${id}-error` : undefined}
                  onChange={(event) => updateDraft('from', event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>To</span>
                <input
                  type="date"
                  className={styles.control}
                  value={draft.to}
                  max={today}
                  required
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? `${id}-error` : undefined}
                  onChange={(event) => updateDraft('to', event.target.value)}
                />
              </label>
              {invalid && (
                <p id={`${id}-error`} className={styles.error} role="alert">
                  The start date must be on or before the end date.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "17 Dec" or "14 Dec – 17 Dec". */
function presetDates(preset: Exclude<RangePreset, 'custom'>): string {
  const { from, to } = presetRange(preset);
  return from === to ? formatShortDate(to) : `${formatShortDate(from)} – ${formatShortDate(to)}`;
}
