import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  /** Stretch to the container width, for the primary action pinned at the bottom. */
  block?: boolean;
};

// Shared by every tappable control: 44 px minimum, visible keyboard focus in ink.
export const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text';

// Section 7: black primary with ivory text, hairline secondary, 6 px corners, no shadows.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-text text-on-primary border border-text enabled:active:bg-wood',
  secondary: 'bg-surface text-text border border-text enabled:active:bg-surface-2',
  ghost: 'bg-transparent text-text border border-transparent enabled:active:bg-surface-2',
};

export function Button({
  variant = 'primary',
  block = false,
  type = 'button',
  className = '',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      data-variant={variant}
      className={`inline-flex min-h-12 min-w-11 items-center justify-center gap-2 rounded-ui px-5 text-body font-semibold tracking-[0.01em] transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING} ${VARIANTS[variant]} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    />
  );
}
