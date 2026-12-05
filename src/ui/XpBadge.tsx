import { BoltIcon } from './icons';

type XpBadgeProps = {
  xp: number;
  /** Show as a gain ("+15 XP"), e.g. on the results screen. */
  gain?: boolean;
};

export function XpBadge({ xp, gain = false }: XpBadgeProps) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-ui border border-border bg-surface px-3 py-1 text-body font-semibold text-text">
      <BoltIcon size={18} className="text-gold" />
      <span className="tabular-nums">
        {gain ? '+' : ''}
        {xp.toLocaleString('en-US')} XP
      </span>
    </span>
  );
}
