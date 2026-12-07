import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// The dock: a strip the app shell keeps pinned at the bottom of the screen, right above the tab
// bar, for a screen's primary button (section 7: "primary button pinned at bottom"). Both sit in
// one sticky footer, so the button never has to know how tall the tab bar is.

/** undefined: no shell (the screen draws its own sticky strip). null: the shell's dock isn't mounted yet. */
export const DockContext = createContext<HTMLElement | null | undefined>(undefined);

/** Shows its children in the shell's dock, or pinned to the bottom on its own outside the shell. */
export function Docked({ children }: { children: ReactNode }) {
  const dock = useContext(DockContext);
  if (dock === undefined) return <div className="sticky bottom-0 z-10">{children}</div>;
  return dock ? createPortal(children, dock) : null;
}

/** The dock element, to tell how much of the screen it covers. */
export const useDock = (): HTMLElement | null | undefined => useContext(DockContext);
