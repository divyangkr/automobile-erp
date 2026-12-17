'use client';

import { useEffect, useRef } from 'react';

/**
 * A row of chips that swipes sideways on phones. Brings the current chip into view, and keeps `data-more` ("start",
 * "end" or "both") up to date so that the CSS can fade the side with more chips.
 */
export function useSwipeStrip<E extends HTMLElement>(current: string | undefined) {
  const ref = useRef<E>(null);

  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const update = () => {
      const start = strip.scrollLeft > 4;
      const end = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4;
      strip.dataset.more = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
    };
    update();
    strip.addEventListener('scroll', update, { passive: true });
    const sizes = new ResizeObserver(update);
    sizes.observe(strip);
    for (const chip of strip.children) sizes.observe(chip);
    return () => {
      strip.removeEventListener('scroll', update);
      sizes.disconnect();
    };
  }, []);

  useEffect(() => {
    const strip = ref.current;
    const chip = strip?.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]');
    if (!strip || !chip) return;
    const { left, width } = chip.getBoundingClientRect();
    strip.scrollLeft += left - strip.getBoundingClientRect().left - (strip.clientWidth - width) / 2;
  }, [current]);

  return ref;
}
