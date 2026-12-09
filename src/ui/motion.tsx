import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

// undefined = no app setting, follow the OS.
const MotionContext = createContext<boolean | undefined>(undefined);

/** Overrides the OS reduced-motion preference for everything inside (the app setting, from F5). */
export function MotionProvider({
  reduceMotion,
  children,
}: {
  reduceMotion?: boolean;
  children: ReactNode;
}) {
  return (
    <MotionContext.Provider value={reduceMotion}>
      {/* CSS only sees the OS setting; this lets the app setting stop transitions too. */}
      {/* Always the same wrapper: swapping it would remount the app when the setting flips. */}
      <div data-motion-root={reduceMotion ? 'reduced' : 'full'} className="contents">
        {children}
      </div>
    </MotionContext.Provider>
  );
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const osPrefersReducedMotion = () => window.matchMedia(QUERY).matches;

/** True when animations should be skipped: the app setting if there is one, else the OS. */
export function useReducedMotion(): boolean {
  const setting = useContext(MotionContext);
  const os = useSyncExternalStore(subscribe, osPrefersReducedMotion, () => false);
  return setting ?? os;
}

/** `data-motion` value for an animated element; CSS keys the animation off it. */
export const useMotionAttr = (): 'full' | 'reduced' => (useReducedMotion() ? 'reduced' : 'full');
