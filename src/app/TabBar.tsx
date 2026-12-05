import type { ComponentType } from 'react';
import { NavLink } from 'react-router';
import { GuitarIcon, PathIcon, TargetIcon, UserIcon } from '../ui';

const TABS: { to: string; label: string; Icon: ComponentType<{ size?: number }> }[] = [
  { to: '/learn', label: 'Learn', Icon: PathIcon },
  { to: '/practice', label: 'Practice', Icon: TargetIcon },
  { to: '/jam', label: 'Jam', Icon: GuitarIcon },
  { to: '/profile', label: 'Profile', Icon: UserIcon },
];

export function TabBar() {
  return (
    <nav aria-label="Main" className="sticky bottom-0 bg-surface pb-[env(safe-area-inset-bottom)]">
      {/* The Les Paul binding stripe is the bar's top edge (section 7). */}
      <div className="binding" aria-hidden="true" />
      <ul className="mx-auto flex max-w-xl">
        {TABS.map(({ to, label, Icon }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              // Active = ink with a short ink bar under the label; inactive = muted. Both pass AA.
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-caption transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text ${
                  isActive ? 'font-semibold text-text' : 'font-medium text-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={22} />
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
