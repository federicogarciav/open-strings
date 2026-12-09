import { useEffect } from 'react';

/** F16.6: the tab and history name the screen ("Practice · Open Strings"). */
export function useTitle(screen: string) {
  useEffect(() => {
    document.title = `${screen} · Open Strings`;
  }, [screen]);
}
