import { useMotionAttr } from './motion';

type ProgressBarProps = {
  /** 0 to 1. */
  value: number;
  label: string;
};

export function ProgressBar({ value, label }: ProgressBarProps) {
  const motion = useMotionAttr();
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2.5 w-full overflow-hidden rounded-[3px] bg-border"
    >
      <div
        data-testid="progress-fill"
        data-motion={motion}
        className={`h-full rounded-[3px] bg-gold ${
          motion === 'full' ? 'transition-[width] duration-200 ease-out' : ''
        }`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
