import type { ComponentType } from 'react';
import { NavLink } from 'react-router';
import { useDueCount } from '../features';
import { GuitarIcon, PathIcon, TargetIcon, UserIcon } from '../ui';

const TABS: { to: string; label: string; Icon: ComponentType<{ size?: number }> }[] = [
  { to: '/learn', label: 'Learn', Icon: PathIcon },
  { to: '/practice', label: 'Practice', Icon: TargetIcon },
  { to: '/jam', label: 'Jam', Icon: GuitarIcon },
  { to: '/profile', label: 'Profile', Icon: UserIcon },
];

/** The badge stops counting here, so it never outgrows the icon. */
const BADGE_MAX = 99;

/**
 * The main tabs: a bar along the bottom on phones, a rail down the left from 1024 px (F16.5). The
 * shell draws both and CSS shows one, so only one is ever in the accessibility tree.
 */
export function TabBar({ rail = false }: { rail?: boolean }) {
  // SRS items due now (F12.3): shown on the Practice tab, read out with its name.
  const due = useDueCount();
  return (
    <nav
      aria-label="Main"
      className={
        rail
          ? 'sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-6 border-r border-border bg-surface px-3 pt-8 lg:flex'
          : 'sticky bottom-0 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden'
      }
    >
      {rail ? (
        <p className="px-3 font-display text-heading">Open Strings</p>
      ) : (
        // The Les Paul binding stripe is the bar's top edge (section 7).
        <div className="binding" aria-hidden="true" />
      )}
      <ul className={rail ? 'flex flex-col gap-1' : 'mx-auto flex max-w-xl'}>
        {TABS.map(({ to, label, Icon }) => (
          <li key={to} className={rail ? '' : 'flex-1'}>
            <NavLink
              to={to}
              // The badge is read with the tab's name: "Practice, 3 due".
              aria-label={to === '/practice' && due > 0 ? `${label}, ${due} due` : undefined}
              // Active = ink with a short ink bar under the label; inactive = muted. Both pass AA.
              className={({ isActive }) =>
                `flex transition-colors duration-(--dur-fast) ease-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text ${
                  rail
                    ? `min-h-11 items-center gap-3 rounded-ui px-3 text-body ${isActive ? 'bg-surface-2' : 'hover:bg-surface-2'}`
                    : 'min-h-14 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-caption'
                } ${isActive ? 'font-semibold text-text' : 'font-medium text-muted hover:text-text'}`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative flex">
                    <Icon size={22} />
                    {to === '/practice' && due > 0 && (
                      <span
                        data-testid="due-badge"
                        aria-hidden="true"
                        className="absolute -top-1.5 left-3.5 min-w-5 rounded-full bg-error px-1 text-center text-caption leading-5 font-semibold text-on-primary tabular-nums"
                      >
                        {due > BADGE_MAX ? `${BADGE_MAX}+` : due}
                      </span>
                    )}
                  </span>
                  {label}
                  {!rail && (
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 h-[3px] w-5 rounded-full ${isActive ? 'bg-text' : 'bg-transparent'}`}
                    />
                  )}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
