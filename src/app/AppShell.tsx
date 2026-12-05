import { Outlet, useLocation } from 'react-router';
import { useOrientation } from '../ui';
import { TabBar } from './TabBar';

export function AppShell() {
  const orientation = useOrientation();
  const { pathname } = useLocation();
  // Jam in landscape gives the whole screen to the neck (docs/PLAN.md F2.3).
  const showTabs = !(orientation === 'landscape' && pathname.startsWith('/jam'));

  return (
    <div className="flex min-h-dvh flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="flex-1 pt-[env(safe-area-inset-top)]">
        <Outlet />
      </div>
      {showTabs && <TabBar />}
    </div>
  );
}
