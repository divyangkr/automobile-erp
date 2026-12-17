'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import button from './Button.module.css';
import styles from './RowMenu.module.css';

export interface RowMenuItem {
  label: string;
  /** Read out instead of the label when it needs the record's name, e.g. "Edit EXP-0015". */
  ariaLabel?: string;
  onSelect: () => void;
  /** Deletes or cancels: red, below a line. */
  danger?: boolean;
}

interface RowMenuProps {
  /** Names the record, e.g. "Actions for EXP-0015". */
  label: string;
  /** Falsy items are skipped; with none left, nothing is drawn. */
  items: (RowMenuItem | false | null | undefined)[];
  disabled?: boolean;
  /** A worded button ("Actions ▾") instead of "⋯", for a page's main set of actions. */
  text?: string;
}

/**
 * "⋯": a record's less-used actions (edit, cancel, delete) behind one small button. The menu floats over the page, so a
 * scrolling table does not cut it off.
 */
export function RowMenu({ label, items, disabled, text }: RowMenuProps) {
  const [at, setAt] = useState<{ top: number; right: number }>();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const shown = items.filter(Boolean) as RowMenuItem[];
  const open = at !== undefined;

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const close = () => setAt(undefined);
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) close();
    };
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (shown.length === 0) return null;

  const toggle = () => {
    if (open || !trigger.current) return setAt(undefined);
    const box = trigger.current.getBoundingClientRect();
    const height = shown.length * 38 + 20;
    const below = box.bottom + 4;
    setAt({
      top: below + height > window.innerHeight ? Math.max(box.top - height, 8) : below,
      // Lined up with the button, but never off the left edge of a phone.
      right: Math.max(8, Math.min(document.documentElement.clientWidth - box.right, document.documentElement.clientWidth - 220)),
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      setAt(undefined);
      trigger.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const all = [...(menu.current?.querySelectorAll<HTMLElement>('button') ?? [])];
      const now = all.indexOf(document.activeElement as HTMLElement);
      all[(now + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={text ? [button.button, button.sm, button.secondary].join(' ') : styles.trigger}
        aria-label={text ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={toggle}
      >
        {text ? (
          <>
            {text}
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className={styles.chevron}>
              <path d="M3 4.5 6 7.5 9 4.5" />
            </svg>
          </>
        ) : (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
          </svg>
        )}
      </button>
      {open &&
        createPortal(
          <div ref={menu} role="menu" aria-label={label} className={styles.menu} style={at} onKeyDown={onKeyDown}>
            {shown.map((item, i) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                aria-label={item.ariaLabel}
                className={[styles.item, item.danger && styles.danger, item.danger && i > 0 && !shown[i - 1].danger && styles.apart].filter(Boolean).join(' ')}
                onClick={() => {
                  setAt(undefined);
                  trigger.current?.focus();
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
