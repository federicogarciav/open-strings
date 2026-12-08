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

export function TabBar() {
  // SRS items due now (F12.3): shown on the Practice tab, read out with its name.
  const due = useDueCount();
  return (
    <nav aria-label="Main" className="sticky bottom-0 bg-surface pb-[env(safe-area-inset-bottom)]">
      {/* The Les Paul binding stripe is the bar's top edge (section 7). */}
      <div className="binding" aria-hidden="true" />
      <ul className="mx-auto flex max-w-xl">
        {TABS.map(({ to, label, Icon }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              // The badge is read with the tab's name: "Practice, 3 due".
              aria-label={to === '/practice' && due > 0 ? `${label}, ${due} due` : undefined}
              // Active = ink with a short ink bar under the label; inactive = muted. Both pass AA.
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-caption transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text ${
                  isActive ? 'font-semibold text-text' : 'font-medium text-muted'
                }`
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
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 h-[3px] w-5 rounded-full ${isActive ? 'bg-text' : 'bg-transparent'}`}
                  />
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
