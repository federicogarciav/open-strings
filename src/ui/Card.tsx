import type { HTMLAttributes } from 'react';

type CardProps = HTMLAttributes<HTMLElement> & {
  /** Names the card as a page region for screen readers. */
  label?: string;
};

export function Card({ label, className = '', ...rest }: CardProps) {
  const classes = `rounded-ui border border-border bg-surface p-4 ${className}`;
  return label ? (
    <section aria-label={label} className={classes} {...rest} />
  ) : (
    <div className={classes} {...rest} />
  );
}
