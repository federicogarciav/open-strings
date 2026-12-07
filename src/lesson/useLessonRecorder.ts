import { useEffect, useState } from 'react';
import {
  RESUME_HEARTS,
  completesUnit,
  lessonXp,
  newSrsItem,
  reachGoal,
  recordLesson,
  settleDay,
  type AnswerRecord,
  type StreakMilestone,
} from '../engine';
import { AttemptLog, SrsRepo, currentStorage, useProgressStore } from '../storage';
import type { LessonData } from './types';

/** What the finish earned, for the results screen. */
export type LessonOutcome = {
  xp: number;
  /** Today's XP reached the daily goal with this lesson: the streak went up. */
  goalReached: boolean;
  /** The streak just reached 7, 30 or 100 days. */
  milestone: StreakMilestone | null;
  /** This lesson was the last one of its unit still to do. */
  unitCompleted: boolean;
};

/**
 * Saves a lesson as it is played (docs/PLAN.md F7.3): every answer goes to the attempt log, the
 * first answer to a tagged fact creates its SRS item, hearts are saved as they change, and the
 * finish saves the completion and the XP. Writes go through the repositories and stores only.
 *
 * Section 5 (F10): the start of a lesson is where a new day begins for the hearts (the daily refill)
 * and for missed days (freezes), and the finish counts today for the streak once the goal is met.
 */
export function useLessonRecorder(lesson: LessonData, unitLessonIds: readonly string[] = []) {
  const [recorder] = useState(() => {
    const { adapter, clock } = currentStorage();
    const startDay = settleDay(useProgressStore.getState().progress, clock()).progress;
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
      /** The hearts the lesson starts with, after the day's refill. */
      hearts: startDay.hearts.current,

      /** Saves the day's refill and the freezes used, if the day had not started yet. */
      start() {
        const { progress, update } = useProgressStore.getState();
        const settled = settleDay(progress, clock()).progress;
        if (settled !== progress) void update({ hearts: settled.hearts, streak: settled.streak });
      },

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

      /** Saves the completion, the XP and the streak, and says what to celebrate. */
      finished({
        accuracy,
        mistakes,
        hearts,
      }: {
        accuracy: number;
        mistakes: number;
        hearts: number;
      }): LessonOutcome {
        const xp = lessonXp({ base: lesson.xp, mistakes, replay });
        const { progress, update } = useProgressStore.getState();
        const at = clock();
        const recorded = recordLesson(progress, { lessonId: lesson.id, accuracy, xp, hearts, at });
        const goal = reachGoal(recorded, at);
        const next = goal.progress;
        void update({
          completedLessons: next.completedLessons,
          xp: next.xp,
          hearts: next.hearts,
          streak: next.streak,
        });
        return {
          xp,
          goalReached: goal.goalReached,
          milestone: goal.milestone,
          unitCompleted: completesUnit(progress.completedLessons, lesson.id, unitLessonIds),
        };
      },
    };
  });
  useEffect(() => recorder.start(), [recorder]);
  return recorder;
}
