import { useEffect, type ReactNode } from 'react';
import { hydrateStores, useHydrationStore } from '../storage';

/**
 * Renders the app only once the stores hold what was saved (docs/PLAN.md F5.2), so nothing shows
 * the defaults for a moment and nothing writes over saved data before it has been read.
 */
export function HydrationGate({ children }: { children: ReactNode }) {
  const hydrated = useHydrationStore((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated) void hydrateStores();
  }, [hydrated]);
  return hydrated ? children : null;
}
