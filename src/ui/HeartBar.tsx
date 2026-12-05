import { HeartIcon } from './icons';

type HeartBarProps = { hearts: number; max?: number };

export function HeartBar({ hearts, max = 5 }: HeartBarProps) {
  const full = Math.min(max, Math.max(0, Math.round(hearts)));
  return (
    <div role="img" aria-label={`${full} of ${max} hearts`} className="inline-flex gap-1">
      {Array.from({ length: max }, (_, i) => (
        <HeartIcon
          key={i}
          size={22}
          filled={i < full}
          data-heart={i < full ? 'full' : 'empty'}
          className={i < full ? 'text-error' : 'text-fret'}
        />
      ))}
    </div>
  );
}
