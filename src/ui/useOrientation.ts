import { useSyncExternalStore } from 'react';

export type Orientation = 'portrait' | 'landscape';

const QUERY = '(orientation: landscape)';

function subscribe(onChange: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const current = (): Orientation => (window.matchMedia(QUERY).matches ? 'landscape' : 'portrait');

/** The screen's current orientation; re-renders when the phone rotates. */
export function useOrientation(): Orientation {
  return useSyncExternalStore(subscribe, current, () => 'portrait');
}
