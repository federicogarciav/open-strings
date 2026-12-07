import { useId } from 'react';
import type { sessionSummary } from '../engine';
import { Button, XpBadge } from '../ui';

type Summary = ReturnType<typeof sessionSummary>;

/** 75 s as "1:15". */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The end of a lesson (docs/PLAN.md F7.3): XP, accuracy and time. */
export function LessonResults({
  summary,
  xp,
  onContinue,
}: {
  summary: Summary;
  xp: number;
  onContinue: () => void;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-1 flex-col gap-6 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <h2 id={titleId} className="text-title leading-tight">
        Lesson complete
      </h2>
      <div className="self-start">
        <XpBadge xp={xp} gain />
      </div>
      <dl className="grid grid-cols-2 gap-3">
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
      <div className="mt-auto">
        <Button block onClick={onContinue}>
          Continue
        </Button>
      </div>
    </section>
  );
}
