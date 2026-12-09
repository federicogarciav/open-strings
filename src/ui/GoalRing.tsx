import { useMotionAttr } from './motion';

type GoalRingProps = {
  /** XP earned today. */
  xp: number;
  /** The daily goal in XP. */
  goal: number;
};

const SIZE = 48;
const STROKE = 5;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = Math.round(2 * Math.PI * RADIUS * 100) / 100;

/** The daily goal ring (docs/PLAN.md F10.2): today's XP as a gold arc, the number in the middle. */
export function GoalRing({ xp, goal }: GoalRingProps) {
  const motion = useMotionAttr();
  const earned = Math.max(0, Math.round(xp));
  const share = goal > 0 ? Math.min(1, earned / goal) : 1;
  const done = earned >= goal;
  const offset = Math.round(LENGTH * (1 - share) * 100) / 100;
  return (
    <div
      role="progressbar"
      aria-label="Daily goal"
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={Math.min(earned, goal)}
      aria-valuetext={`${earned} of ${goal} XP today${done ? ', goal reached' : ''}`}
      data-done={done}
      className="relative inline-flex size-12 shrink-0 items-center justify-center"
    >
      <svg aria-hidden="true" width={SIZE} height={SIZE} className="absolute inset-0 -rotate-90">
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--border)"
          strokeWidth={STROKE}
        />
        <circle
          // New XP draws the arc afresh, fading in: section 7 animates only transform and opacity.
          key={earned}
          data-testid="goal-arc"
          data-motion={motion}
          className={motion === 'full' ? 'animate-[fade-in_var(--dur-base)_var(--ease-out)]' : ''}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--gold)"
          strokeWidth={STROKE}
          strokeLinecap={share > 0 && share < 1 ? 'round' : 'butt'}
          strokeDasharray={LENGTH}
          strokeDashoffset={offset}
        />
      </svg>
      <span aria-hidden="true" className="text-caption font-semibold text-text tabular-nums">
        {earned}
      </span>
    </div>
  );
}
