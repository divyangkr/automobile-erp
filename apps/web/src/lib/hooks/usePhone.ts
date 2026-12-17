'use client';

import { useSyncExternalStore } from 'react';

/** The same width as the phone styles in the CSS modules. */
const PHONE = '(max-width: 639.98px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** True on a phone-sized screen, for pieces that are drawn differently there (lists, filters, navigation). */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false);
}
