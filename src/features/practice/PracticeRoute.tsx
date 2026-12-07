import { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { contentRegistry } from '../../content';
import { findDrill, levelTuning } from '../../engine';
import { currentStorage, useProgressStore, useSettingsStore } from '../../storage';
import { completedLessonNumbers } from './locks';
import { PracticeRun } from './PracticeRun';

/**
 * `#/practice/:drillId/:level`, full screen with no tab bar (docs/PLAN.md F11.2). `?length=endless`
 * for an endless run, a set of 20 otherwise; `?seed=` pins the questions (the e2e tests use it).
 * An unknown drill or a level still locked goes back to the Practice tab. Leaving replaces the run
 * in the history, so Back on the Practice tab doesn't open it again.
 */
export function PracticeRoute() {
  const { drillId = '', level = '' } = useParams();
  const [query] = useSearchParams();
  // Another drill, level or length in the URL is another run, never the one on screen.
  return <OpenRun key={`${drillId}/${level}?${query.toString()}`} />;
}

function OpenRun() {
  const { drillId = '', level: levelParam = '' } = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const progress = useProgressStore((s) => s.progress);
  const current = useSettingsStore((s) => s.settings.tuning);
  const [seed] = useState(() => {
    const pinned = Number.parseInt(query.get('seed') ?? '', 10);
    return Number.isSafeInteger(pinned) ? pinned : currentStorage().clock().getTime() % 2 ** 31;
  });
  // Opened once: the lessons done can't lock a level while it is being played.
  const [done] = useState(() => completedLessonNumbers(progress, contentRegistry));

  const drill = findDrill(drillId);
  const level = drill?.levels.find((l) => String(l.level) === levelParam);
  if (!drill || !level || !done.has(level.unlockedBy)) return <Navigate to="/practice" replace />;

  return (
    <PracticeRun
      title={`${drill.title}, level ${level.level}`}
      level={level}
      tuning={levelTuning(level, current)}
      length={query.get('length') === 'endless' ? 'endless' : 'set'}
      seed={seed}
      onExit={() => navigate('/practice', { replace: true })}
    />
  );
}
