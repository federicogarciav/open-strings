// Small inline icons. They take the text color (currentColor) and are hidden from assistive tech:
// the control or text next to them carries the meaning.
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function HeartIcon({ filled = true, ...rest }: IconProps & { filled?: boolean }) {
  return (
    <Icon fill={filled ? 'currentColor' : 'none'} {...rest}>
      <path d="M12 20.5s-7.5-4.6-9.3-9.4C1.5 7.8 3.6 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.5 3.3 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4z" />
    </Icon>
  );
}

export function FlameIcon(props: IconProps) {
  return (
    <Icon fill="currentColor" {...props}>
      <path d="M12 2.5c.5 3.2 2.4 4.9 4 6.6 1.6 1.7 2.8 3.4 2.8 6 0 3.8-3 6.4-6.8 6.4s-6.8-2.6-6.8-6.4c0-2.4 1.2-4.2 2.6-5.4.2 1.8 1 3 2.2 3.6-.4-3.8.8-7.6 2-10.8z" />
    </Icon>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <Icon fill="currentColor" {...props}>
      <path d="M13.5 2 4.5 13.5h6.5L10 22l9-11.5h-6.5z" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Icon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Icon>
  );
}

export function PathIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
    </Icon>
  );
}

export function TargetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </Icon>
  );
}

export function GuitarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 10 20 4M18 2l4 4" />
      <path d="M11.5 9.5c-1.4-1.4-4.2-1-5.4.8-.6.9-.5 1.8-1.3 2.4-1.2.8-3.1 1-2.6 3.6.4 2.2 3.3 5 5.5 5.5 2.6.5 2.8-1.4 3.6-2.6.6-.8 1.5-.7 2.4-1.3 1.8-1.2 2.2-4 .8-5.4z" />
      <circle cx="10" cy="14" r="1.5" />
    </Icon>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" />
    </Icon>
  );
}
