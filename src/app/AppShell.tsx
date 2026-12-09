import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { usePwaStore } from '../pwa';
import { DockContext, PHONE_LANDSCAPE, Toast, useMediaQuery } from '../ui';
import { TabBar } from './TabBar';

export function AppShell() {
  const phoneLandscape = useMediaQuery(PHONE_LANDSCAPE);
  const { pathname } = useLocation();
  // Jam on a phone in landscape gives the whole screen to the neck (docs/PLAN.md F2.3). A desktop
  // window is wider than tall too, but keeps the bar: it has the room, and no way to rotate back.
  const showTabs = !(phoneLandscape && pathname.startsWith('/jam'));
  // Only tab screens offer the new version, so a reload never cuts a lesson or a drill short. The
  // full-screen neck skips it too: the toast would sit on Jam's chord strip.
  const reload = usePwaStore((s) => s.reload);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const footer = useRef<HTMLDivElement>(null);

  // The footer covers the bottom of the page. Telling the page how tall it is keeps focus and
  // scrollIntoView from parking anything underneath it (a toast in the dock makes it taller).
  useEffect(() => {
    const el = footer.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => {
      root.style.scrollPaddingBottom = `${el.getBoundingClientRect().height}px`;
    };
    // Now, then on every change in size (the observer's first call comes a frame later).
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.scrollPaddingBottom = '';
    };
  }, []);

  return (
    <DockContext.Provider value={dock}>
      <div className="flex min-h-dvh pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        {showTabs && <TabBar rail />}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 pt-[env(safe-area-inset-top)]">
            <Outlet />
          </div>
          {/* A screen's pinned button (the dock) and the tab bar stick to the bottom together. */}
          <div ref={footer} className="sticky bottom-0 z-10">
            {reload && showTabs && (
              <div className="px-3 pb-2">
                <Toast
                  message="New version available"
                  action={{ label: 'Reload', onClick: reload }}
                  onDismiss={() => usePwaStore.setState({ reload: null })}
                />
              </div>
            )}
            <div ref={setDock} />
            {showTabs && <TabBar />}
          </div>
        </div>
      </div>
    </DockContext.Provider>
  );
}
