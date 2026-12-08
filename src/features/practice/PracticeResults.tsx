import { useId } from 'react';
import type { PracticeSummary } from '../../engine';
import { formatDuration } from '../../lesson';
import { Button, Confetti, XpBadge } from '../../ui';
import type { PracticeOutcome } from './usePracticeRecorder';

/**
 * The end of a practice run (docs/PLAN.md F11.2): right answers, accuracy, time and XP. Practice
 * XP counts toward the daily goal and streak, so reaching them is celebrated as in a lesson (F10.2).
 */
export function PracticeResults({
  title = 'Practice done',
  summary,
  outcome,
  seed,
  onContinue,
}: {
  /** The heading: a review (F12.3) ends with the same screen under its own name. */
  title?: string;
  summary: PracticeSummary;
  outcome: PracticeOutcome;
  /** Places the confetti. */
  seed: number;
  onContinue: () => void;
}) {
  const titleId = useId();
  const { goalReached, milestone } = outcome;
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-1 flex-col gap-6 px-4 pt-[max(2rem,env(safe-area-inset-top))]"
    >
      {(goalReached || milestone !== null) && (
        <Confetti size={milestone !== null ? 'big' : 'small'} seed={seed} />
      )}
      <h2 id={titleId} className="text-title leading-tight">
        {title}
      </h2>
      {(milestone !== null || goalReached) && (
        <ul className="flex flex-col gap-1">
          {milestone !== null && (
            <li className="font-display text-heading">{`${milestone}-day streak`}</li>
          )}
          {goalReached && (
            <li className="text-body font-semibold text-gold-text">Daily goal reached</li>
          )}
        </ul>
      )}
      <div className="self-start">
        <XpBadge xp={summary.xp} gain />
      </div>
      {/* Two columns in portrait, like the lesson results: endless runs reach scores like 118/124,
          too wide for a third of the screen, so that tile takes the whole row. */}
      <dl className="grid grid-cols-2 gap-3 landscape:grid-cols-3">
        <div className="col-span-2 rounded-ui border border-border bg-surface p-4 landscape:col-span-1">
          <dt className="text-caption text-muted">Right</dt>
          <dd data-testid="result-correct" className="font-display text-title tabular-nums">
            {`${summary.correct}/${summary.answered}`}
          </dd>
        </div>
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
      <div className="sticky bottom-0 mt-auto bg-bg pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button block onClick={onContinue}>
          Continue
        </Button>
      </div>
    </section>
  );
}
