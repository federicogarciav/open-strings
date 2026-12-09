import type { ReactNode } from 'react';
import { FOCUS_RING } from './Button';
import { degreeColor, degreeRole } from './degreeColor';

type ChipProps = {
  children: ReactNode;
  /** Shows the degree color as a swatch before the label, e.g. "b3". */
  degree?: string | number;
  /** With onClick the chip is a toggle button. */
  selected?: boolean;
  onClick?: () => void;
};

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-ui border px-3.5 text-body font-medium';

function Swatch({ degree }: { degree: string | number }) {
  // Roots are square-ish everywhere (section 7), so the swatch is too.
  const root = degreeRole(degree) === 'root';
  return (
    <span
      data-degree-swatch=""
      aria-hidden="true"
      className={`size-3 shrink-0 ${root ? 'rounded-[2px]' : 'rounded-full'}`}
      style={{ backgroundColor: degreeColor(degree) }}
    />
  );
}

export function Chip({ children, degree, selected = false, onClick }: ChipProps) {
  const swatch = degree === undefined ? null : <Swatch degree={degree} />;
  if (!onClick) {
    return (
      <span className={`${BASE} min-h-8 border-border bg-surface text-text`}>
        {swatch}
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`${BASE} min-h-11 min-w-11 transition-colors duration-150 ease-out ${FOCUS_RING} ${
        selected
          ? 'border-text bg-text text-on-primary'
          : 'border-border bg-surface text-text hover:bg-surface-2'
      }`}
    >
      {swatch}
      {children}
    </button>
  );
}
