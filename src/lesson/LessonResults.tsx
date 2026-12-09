import { useId } from 'react';
import type { sessionSummary } from '../engine';
import { Button, Confetti, XpBadge } from '../ui';
import { useMotionAttr } from '../ui/motion';
import type { LessonOutcome } from './useLessonRecorder';

type Summary = ReturnType<typeof sessionSummary>;

/** 75 s as "1:15". */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The end of a lesson (docs/PLAN.md F7.3): XP, accuracy and time. Confetti celebrates it (F10.2):
 * small for a lesson, big when it completes the unit or the streak reaches 7, 30 or 100 days.
 */
export function LessonResults({
  summary,
  outcome,
  seed,
  onContinue,
}: {
  summary: Summary;
  outcome: LessonOutcome;
  /** Places the confetti. */
  seed: number;
  onContinue: () => void;
}) {
  const titleId = useId();
  const { xp, goalReached, milestone, unitCompleted } = outcome;
  const big = unitCompleted || milestone !== null;
  // F16.7: the parts rise in one after another; `both` keeps each hidden until its turn.
  const full = useMotionAttr() === 'full';
  const rise = (step: number) =>
    full
      ? {
          className: 'animate-[rise-in_var(--dur-slow)_var(--ease-out)_both]',
          style: { animationDelay: `${step * 80}ms` },
        }
      : {};
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-1 flex-col gap-6 px-4 pt-[max(2rem,env(safe-area-inset-top))]"
    >
      <Confetti size={big ? 'big' : 'small'} seed={seed} />
      <h2
        id={titleId}
        className={`text-title leading-tight ${rise(0).className ?? ''}`}
        style={rise(0).style}
      >
        Lesson complete
      </h2>
      {(unitCompleted || milestone !== null || goalReached) && (
        <ul className={`flex flex-col gap-1 ${rise(1).className ?? ''}`} style={rise(1).style}>
          {unitCompleted && <li className="font-display text-heading">Unit complete</li>}
          {milestone !== null && (
            <li className="font-display text-heading">{`${milestone}-day streak`}</li>
          )}
          {goalReached && (
            <li className="text-body font-semibold text-gold-text">Daily goal reached</li>
          )}
        </ul>
      )}
      <div className={`self-start ${rise(2).className ?? ''}`} style={rise(2).style}>
        <XpBadge xp={xp} gain />
      </div>
      <dl className={`grid grid-cols-2 gap-3 ${rise(3).className ?? ''}`} style={rise(3).style}>
        <div className="rounded-ui border border-border bg-surface p-4">
          <dt className="text-caption text-muted">Accuracy</dt>
          <dd data-testid="result-accuracy" className="font-display text-title tabular-nums">
            {`${Math.round(summary.accuracy * 100)}%`}
          </dd>
        </div>
        <div className="rounded-ui border border-border bg-surface p-4">
          <dt className="text-caption text-muted">Time</dt>
          <dd data-testid="result-time" className="font-display text-title tabular-nums">
            {formatDuration(summary.ms)}
          </dd>
        </div>
      </dl>
      {/* Pinned, so the only way on stays in reach when the celebration lines fill a landscape screen. */}
      <div className="sticky bottom-0 mt-auto bg-bg pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button block onClick={onContinue}>
          Continue
        </Button>
      </div>
    </section>
  );
}
