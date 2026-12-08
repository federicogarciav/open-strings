import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { dueCount } from '../../engine';
import { SrsRepo, currentStorage, useSettingsStore, type SrsItem } from '../../storage';

/**
 * The saved SRS items, or null while they load. Read again on every route change, so the Practice
 * tab and its badge show what a lesson or a review just saved (docs/PLAN.md F12.3).
 */
export function useSrsItems(): SrsItem[] | null {
  const { pathname } = useLocation();
  const [items, setItems] = useState<SrsItem[] | null>(null);
  useEffect(() => {
    let live = true;
    new SrsRepo(currentStorage().adapter).load().then(
      (list) => live && setItems(list),
      () => live && setItems([]),
    );
    return () => {
      live = false;
    };
  }, [pathname]);
  return items;
}

/** How many items are due now in the tuning played now: the Practice tab's badge. */
export function useDueCount(): number {
  const items = useSrsItems();
  const tuning = useSettingsStore((s) => s.settings.tuning);
  return items ? dueCount(items, tuning, currentStorage().clock()) : 0;
}
