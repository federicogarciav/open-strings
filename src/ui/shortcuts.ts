import { useEffect, useRef } from 'react';

/** Places that own their keys: typing, a dialog, and the fretboard (arrows move, Enter taps). */
const OWNERS =
  'input:not([type=radio]), textarea, select, [contenteditable], dialog, [data-testid="fretboard"]';

/**
 * Page-wide keyboard shortcuts (F16.4). Skipped with a modifier held, on a repeat, inside an
 * OWNER, and for Enter or Space on a button or link, which click it themselves.
 */
export function useShortcuts(onKey: (e: KeyboardEvent) => void) {
  const latest = useRef(onKey);
  useEffect(() => {
    latest.current = onKey;
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(OWNERS)) return;
      if ((e.key === 'Enter' || e.key === ' ') && target?.closest('button, a')) return;
      latest.current(e);
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
