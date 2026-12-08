import { useSyncExternalStore } from 'react';

export type Orientation = 'portrait' | 'landscape';

const QUERY = '(orientation: landscape)';

/**
 * A phone on its side: wider than tall, and short. A desktop window or a tablet is wider than tall
 * too, but has the height for the tab bar (iPhone and Pixel landscape heights are 390 to 430 px).
 */
export const PHONE_LANDSCAPE = '(orientation: landscape) and (max-height: 500px)';

/** Whether the media query matches now; re-renders when that changes (a rotation, a resize). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The screen's current orientation; re-renders when the phone rotates. */
export function useOrientation(): Orientation {
  return useMediaQuery(QUERY) ? 'landscape' : 'portrait';
}
