'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Modal.module.css';

const FIELD = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open dialogs, so only the top one reacts to Escape and the page stays locked until the last one closes.
const openStack: string[] = [];

interface ModalProps {
  title: ReactNode;
  /** A short line under the title. */
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** `lg` for long forms (quotations, vehicles, variants). */
  size?: 'md' | 'lg';
  /** `alertdialog` for confirmations. */
  role?: 'dialog' | 'alertdialog';
  /** Hide the × button (confirmations have their own buttons). */
  hideClose?: boolean;
  /** Phones: slides up from the bottom of the screen and closes on a tap outside. For choices and details, not for forms. */
  sheet?: boolean;
}

/**
 * A box floating in the centre of the screen over a dimmed page, wherever the page is scrolled to.
 * Escape and the × button close it; clicking outside does not, so a half-filled form is not lost.
 * Focus moves to the first field (never to ×), stays inside it, and returns to where it was when the box closes.
 */
export function Modal({ title, description, onClose, children, size = 'md', role = 'dialog', hideClose = false, sheet = false }: ModalProps) {
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!mounted) return;
    const previous = document.activeElement as HTMLElement | null;
    openStack.push(id);
    document.body.style.overflow = 'hidden';

    const box = boxRef.current;
    const body = box?.querySelector<HTMLElement>('[data-modal-body]');
    const focusFirst = () => {
      // A sheet's first field would open the keyboard over it.
      if (sheet) return false;
      const first = body?.querySelector<HTMLElement>(FIELD) ?? body?.querySelector<HTMLElement>('[data-confirm]');
      first?.focus();
      return Boolean(first);
    };
    // A form that loads its lists first gets the focus when it appears, unless the user has moved on.
    const late = new MutationObserver(() => {
      if (document.activeElement !== box || focusFirst()) late.disconnect();
    });
    if (!focusFirst()) {
      box?.focus();
      if (body && !sheet) late.observe(body, { childList: true, subtree: true });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== id || !box) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const [firstItem, lastItem] = [items[0], items[items.length - 1]];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      late.disconnect();
      document.removeEventListener('keydown', onKeyDown);
      openStack.splice(openStack.indexOf(id), 1);
      if (openStack.length === 0) document.body.style.overflow = '';
      if (previous?.isConnected) previous.focus();
    };
  }, [mounted, id, sheet]);

  if (!mounted) return null;

  return createPortal(
    <div className={`${styles.backdrop} ${sheet ? styles.low : ''}`} onClick={sheet ? (event) => event.target === event.currentTarget && onCloseRef.current() : undefined}>
      <div
        ref={boxRef}
        className={[styles.box, size === 'lg' && styles.large, sheet && styles.sheet].filter(Boolean).join(' ')}
        role={role}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        tabIndex={-1}
      >
        <header className={styles.header}>
          <div className={styles.heading}>
            <h2 id={`${id}-title`} className={styles.title}>
              {title}
            </h2>
            {description && (
              <p id={`${id}-description`} className={styles.description}>
                {description}
              </p>
            )}
          </div>
          {!hideClose && (
            <button type="button" className={styles.close} onClick={() => onCloseRef.current()} aria-label="Close">
              ×
            </button>
          )}
        </header>
        <div className={styles.body} data-modal-body>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
