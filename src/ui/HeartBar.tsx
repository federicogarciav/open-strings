import { useState } from 'react';
import { HeartIcon } from './icons';

type HeartBarProps = { hearts: number; max?: number };

export function HeartBar({ hearts, max = 5 }: HeartBarProps) {
  const full = Math.min(max, Math.max(0, Math.round(hearts)));
  // The heart that just emptied animates once (F16.2): remember the count it came from.
  const [shown, setShown] = useState(full);
  const [lost, setLost] = useState<number | null>(null);
  if (full !== shown) {
    setShown(full);
    setLost(full < shown ? full : null);
  }
  return (
    <div role="img" aria-label={`${full} of ${max} hearts`} className="inline-flex gap-1">
      {Array.from({ length: max }, (_, i) => (
        <HeartIcon
          key={i}
          size={22}
          filled={i < full}
          data-heart={i < full ? 'full' : 'empty'}
          data-heart-lost={i === lost ? '' : undefined}
          className={`${i < full ? 'text-error in-[.on-wood]:stroke-on-primary' : 'text-fret'} ${
            i === lost ? 'animate-[heart-lose_var(--dur-slow)_var(--ease-out)]' : ''
          }`}
        />
      ))}
    </div>
  );
}
