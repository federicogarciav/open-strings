import { useEffect, useState } from 'react';
import {
  XP_PER_CORRECT,
  awardXp,
  leitner,
  recordSrsAnswer,
  settleDay,
  type PracticeAnswer,
  type StreakMilestone,
} from '../../engine';
import { AttemptLog, SrsRepo, currentStorage, useProgressStore, type SrsItem } from '../../storage';

/** What the run earned toward the streak, for the results screen. */
export type PracticeOutcome = {
  /** Today's XP reached the daily goal during the run: the streak went up. */
  goalReached: boolean;
  /** The streak reached 7, 30 or 100 days during the run. */
  milestone: StreakMilestone | null;
};

/**
 * Saves a practice run or a review as it is played (docs/PLAN.md F11.2, F12.3), so leaving at any
 * point keeps it: every answer goes to the attempt log, a right one pays its XP through awardXp
 * (today's goal ring, the streak and its milestones). In practice an SRS item the player already
 * has is counted as seen; in a review the scheduler moves it between boxes too. Neither creates
 * SRS items: section 5 makes them in lessons. Writes go through the repositories and stores only.
 */
export function usePracticeRecorder(source: 'practice' | 'review' = 'practice') {
  const [recorder] = useState(() => {
    const { adapter, clock } = currentStorage();
    const attempts = new AttemptLog(adapter);
    const srs = new SrsRepo(adapter, clock);
    // Loaded once; answers update this copy so two quick answers to one fact both count.
    const items = srs.load().then(
      (list) => new Map(list.map((item) => [item.id, item])),
      () => new Map<string, SrsItem>(),
    );
    const outcome: PracticeOutcome = { goalReached: false, milestone: null };

    return {
      clock,
      outcome,

      /** Saves the freezes used for missed days, if the day had not started yet. */
      start() {
        const { progress, update } = useProgressStore.getState();
        const settled = settleDay(progress, clock()).progress;
        if (settled !== progress) void update({ hearts: settled.hearts, streak: settled.streak });
      },

      answered({ question, correct, ms }: Pick<PracticeAnswer, 'question' | 'correct' | 'ms'>) {
        const at = clock();
        void attempts.append({
          at: at.toISOString(),
          questionType: question.type,
          srsItemId: question.srsItemId,
          correct,
          ms: Math.max(0, Math.round(ms)),
          source,
        });
        if (correct) {
          const { progress, update } = useProgressStore.getState();
          const goal = awardXp(progress, XP_PER_CORRECT, at);
          void update({ xp: goal.progress.xp, streak: goal.progress.streak });
          if (goal.goalReached) outcome.goalReached = true;
          if (goal.milestone !== null) outcome.milestone = goal.milestone;
        }
        const id = question.srsItemId;
        if (id === undefined) return;
        void items.then((byId) => {
          const item = byId.get(id);
          if (!item) return;
          const next =
            source === 'review'
              ? leitner.answer(item, { correct, ms }, at)
              : recordSrsAnswer(item, correct, at);
          byId.set(id, next);
          return srs.upsert([next]);
        });
      },
    };
  });
  useEffect(() => recorder.start(), [recorder]);
  return recorder;
}
