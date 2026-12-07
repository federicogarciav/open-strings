import { useState } from 'react';
import { RESUME_HEARTS, lessonXp, newSrsItem, recordLesson, type AnswerRecord } from '../engine';
import { AttemptLog, SrsRepo, currentStorage, useProgressStore } from '../storage';
import type { LessonData } from './types';

/**
 * Saves a lesson as it is played (docs/PLAN.md F7.3): every answer goes to the attempt log, the
 * first answer to a tagged fact creates its SRS item, hearts are saved as they change, and the
 * finish saves the completion and the XP. Writes go through the repositories and stores only.
 */
export function useLessonRecorder(lesson: LessonData) {
  const [recorder] = useState(() => {
    const { adapter, clock } = currentStorage();
    const attempts = new AttemptLog(adapter);
    const srs = new SrsRepo(adapter, clock);
    // Answers wait for this before creating items, so an item is never created twice.
    const known = srs.load().then(
      (items) => new Set(items.map((item) => item.id)),
      () => new Set<string>(),
    );
    const replay = lesson.id in useProgressStore.getState().progress.completedLessons;
    const saveHearts = (current: number) => {
      const { progress, update } = useProgressStore.getState();
      if (progress.hearts.current !== current) {
        void update({ hearts: { ...progress.hearts, current } });
      }
    };

    return {
      clock,
      /** The hearts the lesson starts with. */
      hearts: useProgressStore.getState().progress.hearts.current,

      answered(record: AnswerRecord, hearts: number) {
        const at = clock();
        const { question, correct, ms, source } = record;
        void attempts.append({
          at: at.toISOString(),
          questionType: question.type,
          srsItemId: question.srsItemId,
          correct,
          ms: Math.max(0, Math.round(ms)),
          source,
        });
        // Hearts won back in a refill round count once the round is over: quitting half-way
        // through must not let the next start skip it (section 5: min 3 hearts to resume).
        if (source === 'lesson' || hearts >= RESUME_HEARTS) saveHearts(hearts);
        if (source !== 'lesson') return;
        void known.then((ids) => {
          const item = newSrsItem(question, correct, lesson.srsTags, ids, at);
          if (!item) return;
          ids.add(item.id);
          return srs.upsert([item]);
        });
      },

      /** Saves the completion and returns the XP earned. */
      finished({
        accuracy,
        mistakes,
        hearts,
      }: {
        accuracy: number;
        mistakes: number;
        hearts: number;
      }) {
        const xp = lessonXp({ base: lesson.xp, mistakes, replay });
        const { progress, update } = useProgressStore.getState();
        const next = recordLesson(progress, {
          lessonId: lesson.id,
          accuracy,
          xp,
          hearts,
          at: clock(),
        });
        void update({ completedLessons: next.completedLessons, xp: next.xp, hearts: next.hearts });
        return xp;
      },
    };
  });
  return recorder;
}
