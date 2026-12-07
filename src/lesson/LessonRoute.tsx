import { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { currentStorage } from '../storage';
import { fixtureLesson } from './fixture';
import { LessonPlayer } from './LessonPlayer';
import type { Lesson } from './types';

/** The lessons the player can open. F8.1 replaces this with the content registry. */
const LESSONS: Record<string, Lesson> = { [fixtureLesson.id]: fixtureLesson };

/**
 * `#/lesson/:lessonId`, full screen with no tab bar. `?seed=` pins the questions (the e2e tests use
 * it); without it each visit gets new ones. An unknown lesson goes back to Learn. Leaving replaces
 * the lesson in the history, so Back on Learn doesn't open it again.
 */
export function LessonRoute() {
  const { lessonId = '' } = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const [seed] = useState(() => {
    const pinned = Number.parseInt(query.get('seed') ?? '', 10);
    return Number.isSafeInteger(pinned) ? pinned : currentStorage().clock().getTime() % 2 ** 31;
  });
  const lesson = Object.hasOwn(LESSONS, lessonId) ? LESSONS[lessonId] : undefined;
  if (!lesson) return <Navigate to="/learn" replace />;
  return (
    <LessonPlayer
      key={lesson.id}
      lesson={lesson}
      seed={seed}
      onExit={() => navigate('/learn', { replace: true })}
    />
  );
}
