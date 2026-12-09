import { useMotionAttr } from './motion';

type ProgressBarProps = {
  /** 0 to 1. */
  value: number;
  label: string;
  /** On the lesson's rosewood header: a thin ivory string instead of the gold bar (F16.2). */
  onWood?: boolean;
};

export function ProgressBar({ value, label, onWood = false }: ProgressBarProps) {
  const motion = useMotionAttr();
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`w-full overflow-hidden rounded-[3px] bg-border ${onWood ? 'h-1' : 'h-2.5'}`}
    >
      <div
        data-testid="progress-fill"
        data-motion={motion}
        className={`h-full origin-left rounded-[3px] ${onWood ? 'bg-on-primary' : 'bg-gold'} ${
          motion === 'full' ? 'transition-transform duration-(--dur-base) ease-(--ease-out)' : ''
        }`}
        style={{ transform: `scaleX(${percent / 100})` }}
      />
    </div>
  );
}
