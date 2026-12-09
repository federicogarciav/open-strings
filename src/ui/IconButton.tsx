import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { FOCUS_RING } from './Button';

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  /** Accessible name: an icon alone says nothing to a screen reader. */
  label: string;
  /** Set for on/off toggles (sound, note names). */
  pressed?: boolean;
  children: ReactNode;
};

export function IconButton({
  label,
  pressed,
  type = 'button',
  className = '',
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      className={`inline-flex size-11 items-center justify-center rounded-ui text-text transition-colors duration-(--dur-fast) ease-out enabled:hover:bg-surface-2 enabled:active:bg-surface-2 aria-pressed:bg-surface-2 disabled:text-muted ${FOCUS_RING} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
