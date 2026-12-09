import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { contentRegistry } from '../content';
import { SrsRepo, currentStorage, type SrsItem } from '../storage';
import { Button } from '../ui';
import { LessonPlayer } from './LessonPlayer';
import type { Lesson } from './types';

type Loading = { id: string; lesson?: Lesson; srsItems?: SrsItem[]; failed?: boolean };

/**
 * `#/lesson/:lessonId`, full screen with no tab bar. `?seed=` pins the questions (the e2e tests use
 * it); without it each visit gets new ones. An unknown lesson goes back to Learn. The lesson's
 * cards and quiz load from the content registry when it opens (F8.1), with the saved SRS items
 * its refill round draws from (F12.3). Leaving replaces the lesson
 * in the history, so Back on Learn doesn't open it again.
 */
export function LessonRoute() {
  const { lessonId = '' } = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const [seed] = useState(() => {
    const pinned = Number.parseInt(query.get('seed') ?? '', 10);
    return Number.isSafeInteger(pinned) ? pinned : currentStorage().clock().getTime() % 2 ** 31;
  });
  const known = contentRegistry.lessonSummary(lessonId) !== undefined;
  const [loading, setLoading] = useState<Loading>({ id: lessonId });
  const [attempt, setAttempt] = useState(0);
  // F16.7: a lesson that loads within 150 ms never flashes the loading text.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 150);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!known) return;
    let live = true;
    // Unreadable SRS items only cost the refill round its picks: the lesson still opens.
    const srsItems = new SrsRepo(currentStorage().adapter).load().catch((): SrsItem[] => []);
    Promise.all([contentRegistry.loadLesson(lessonId), srsItems]).then(
      ([lesson, items]) => live && setLoading({ id: lessonId, lesson, srsItems: items }),
      () => live && setLoading({ id: lessonId, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [known, lessonId, attempt]);

  const leave = () => navigate('/learn', { replace: true });
  if (!known) return <Navigate to="/learn" replace />;
  const current = loading.id === lessonId ? loading : { id: lessonId };

  if (current.failed) {
    return (
      <main className="flex min-h-dvh flex-col gap-4 px-4 pt-8">
        <h2 className="text-title leading-tight">This lesson didn't load</h2>
        <p className="text-body text-muted">Check your connection and try again.</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={leave}>
            Back to Learn
          </Button>
          <Button
            onClick={() => {
              setLoading({ id: lessonId });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </main>
    );
  }
  if (!current.lesson) {
    return (
      <main className="flex min-h-dvh items-center justify-center" aria-busy="true">
        {slow && <p className="text-body text-muted">Loading the lesson…</p>}
      </main>
    );
  }
  const { lesson } = current;
  return (
    <LessonPlayer
      key={lesson.id}
      lesson={lesson}
      seed={seed}
      srsItems={current.srsItems}
      onExit={leave}
      unitLessonIds={contentRegistry.units.find((u) => u.id === lesson.unitId)?.lessonIds}
    />
  );
}
