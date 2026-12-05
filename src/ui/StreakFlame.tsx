import { FlameIcon } from './icons';

type StreakFlameProps = {
  days: number;
  /** Whether today already counts. Unlit flame = practice today to keep it. */
  active: boolean;
};

export function StreakFlame({ days, active }: StreakFlameProps) {
  const label = `${days} day streak${active ? '' : ', not extended today'}`;
  // The flame carries the color; the count stays in ink so it passes AA on every surface.
  return (
    <span
      role="img"
      aria-label={label}
      className="inline-flex items-center gap-1 text-body font-semibold text-text tabular-nums"
    >
      <FlameIcon size={22} className={active ? 'text-streak' : 'text-muted'} />
      <span aria-hidden="true">{days}</span>
    </span>
  );
}
