import { useEffect, useState } from 'react';
import { AttemptLog, currentStorage, useProgressStore, type Attempt } from '../../storage';
import { FlameIcon } from '../../ui';
import { QUESTION_TYPE_LABELS, profileStats } from './stats';

/** "2026-12-07" as "Dec 7". */
function shortDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function Tile({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-ui border border-border bg-surface p-3">
      <dt className="text-caption text-muted">{label}</dt>
      <dd
        data-testid={`stat-${id}`}
        className="flex items-center gap-1 font-display text-title leading-none tabular-nums"
      >
        {children}
      </dd>
    </div>
  );
}

/** The Profile stats (docs/PLAN.md F10.3), from progress and the attempt log. */
export function StatsPanel() {
  const progress = useProgressStore((s) => s.progress);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  useEffect(() => {
    let live = true;
    new AttemptLog(currentStorage().adapter).list().then(
      (list) => live && setAttempts(list),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  const now = currentStorage().clock();
  const stats = profileStats(progress, attempts, now);
  const best = Math.max(1, stats.xpBestDay);

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-3 gap-3">
        <Tile id="streak" label="Streak">
          <FlameIcon size={22} className={stats.activeToday ? 'text-streak' : 'text-muted'} />
          {stats.streak}
        </Tile>
        <Tile id="longest" label="Longest">
          {stats.longest}
        </Tile>
        <Tile id="lessons" label="Lessons done">
          {stats.lessonsDone}
        </Tile>
      </dl>

      <div className="flex flex-col gap-2">
        <h3 className="font-sans text-body font-semibold">Last 30 days</h3>
        <p className="text-caption text-muted tabular-nums">{`${stats.xpLast30Days} XP in the last 30 days`}</p>
        <ol
          aria-label="XP, last 30 days"
          className="flex h-24 items-end gap-0.5 border-b border-border"
        >
          {stats.xpByDay.map(({ day, xp }) => (
            <li key={day} className="flex h-full flex-1 items-end">
              <span
                data-bar
                aria-hidden="true"
                className="block w-full rounded-t-[2px] bg-gold"
                style={{ height: `${(xp / best) * 100}%` }}
              />
              <span className="sr-only">{`${shortDay(day)}: ${xp} XP`}</span>
            </li>
          ))}
        </ol>
        {stats.xpLast30Days === 0 && (
          <p className="text-body text-muted">Finish a lesson or a drill and your XP shows here.</p>
        )}
        <div aria-hidden="true" className="flex justify-between text-caption text-muted">
          <span>{shortDay(stats.xpByDay[0]!.day)}</span>
          <span>Today</span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-sans text-body font-semibold">Accuracy</h3>
        {stats.accuracy.length === 0 ? (
          <p className="text-body text-muted">No answers yet.</p>
        ) : (
          <ul aria-label="Accuracy by question type" className="flex flex-col gap-3">
            {stats.accuracy.map((a) => (
              <li key={a.type} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-body">{QUESTION_TYPE_LABELS[a.type]}</span>
                  <span className="text-body font-semibold tabular-nums">{`${a.percent}%`}</span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full overflow-hidden rounded-[3px] bg-border"
                >
                  <div className="h-full bg-gold" style={{ width: `${a.percent}%` }} />
                </div>
                <span className="text-caption text-muted tabular-nums">{`${a.correct} of ${a.total} right`}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
