'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { formatTime } from '@/lib/format';
import { TextField } from './FormField';
import styles from './ComboField.module.css';

/** Every 15 minutes through the day, "HH:MM". */
const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);

/** "3:45 pm", "3.45pm", "15:45", "4pm", "1545" → "HH:MM"; undefined when it is not a time. */
export function parseTime(text: string): string | undefined {
  const m = text.trim().toLowerCase().replace(/\s+/g, '').match(/^(\d{1,2})(?:[:.]?(\d{2}))?(a|am|p|pm)?$/);
  if (!m) return undefined;
  let hours = Number(m[1]);
  const minutes = Number(m[2] ?? 0);
  const suffix = m[3]?.[0];
  if (minutes > 59) return undefined;
  if (suffix) {
    if (hours < 1 || hours > 12) return undefined;
    if (suffix === 'p' && hours < 12) hours += 12;
    if (suffix === 'a' && hours === 12) hours = 0;
  } else if (hours > 23) return undefined;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** The listed time at or just before `time`. */
const nearest = (time: string) => Math.max(0, TIMES.filter((t) => t <= time).length - 1);

interface TimeFieldProps {
  label: string;
  /** "HH:MM", or empty. */
  value: string;
  onChange: (time: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  /** Where the list opens when nothing is chosen. */
  scrollTo?: string;
}

/**
 * A time: type it in any usual way ("3:45 pm", "15:45", "4pm") or pick from a list every 15 minutes. Shown as
 * "3:45 pm"; the value is "HH:MM". Text that is not a time puts the last good value back.
 */
export function TimeField({ label, value, onChange, error, hint, required, scrollTo = '10:00' }: TimeFieldProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState(value ? formatTime(value) : '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(nearest(value || scrollTo));
  const [place, setPlace] = useState<CSSProperties>();
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const wasOpen = useRef(false);

  // Follow changes made elsewhere.
  useEffect(() => {
    if (!open) setText(value ? formatTime(value) : '');
  }, [value, open]);

  // Float the list over everything (a popup's scrolling body would cut it off), below the field or above it.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const input = wrapRef.current?.querySelector('input');
      if (!input) return;
      const r = input.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 180 && above > below;
      setPlace({
        position: 'fixed',
        left: r.left,
        width: r.width,
        right: 'auto',
        maxHeight: Math.min(240, up ? above : below),
        ...(up ? { top: 'auto', bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'center' });
  }, [active, open, place]);

  const show = () => {
    if (open) return;
    setActive(nearest(value || scrollTo));
    setOpen(true);
  };

  const commit = (time: string | undefined) => {
    setOpen(false);
    if (time) {
      setText(formatTime(time));
      if (time !== value) onChange(time);
    } else {
      setText(value ? formatTime(value) : '');
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return show();
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + TIMES.length) % TIMES.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      commit(parseTime(text) ?? (open ? TIMES[active] : undefined));
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      commit(undefined);
    }
  };

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <TextField
        label={label}
        required={required}
        error={error}
        hint={hint}
        value={text}
        placeholder="e.g. 11:30 am"
        inputMode="text"
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        className={styles.suggest}
        onChange={(event) => {
          setText(event.target.value);
          const typed = parseTime(event.target.value);
          if (typed) setActive(nearest(typed));
          setOpen(true);
        }}
        onFocus={(event) => {
          event.target.select();
          show();
        }}
        onMouseMove={(event) => {
          const input = event.currentTarget;
          input.style.cursor = event.clientX > input.getBoundingClientRect().right - 36 ? 'pointer' : '';
        }}
        onMouseDown={() => {
          wasOpen.current = open;
        }}
        onClick={(event) => {
          const r = event.currentTarget.getBoundingClientRect();
          if (wasOpen.current && event.clientX > r.right - 36) setOpen(false);
          else show();
        }}
        onBlur={() => commit(parseTime(text))}
        onKeyDown={onKeyDown}
      />
      {open && place && (
        <ul ref={listRef} id={listId} role="listbox" aria-label={label} className={styles.list} style={place}>
          {TIMES.map((t, i) => (
            <li
              key={t}
              data-index={i}
              role="option"
              aria-selected={t === value}
              className={[styles.option, i === active && styles.active].filter(Boolean).join(' ')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => commit(t)}
            >
              {formatTime(t)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
