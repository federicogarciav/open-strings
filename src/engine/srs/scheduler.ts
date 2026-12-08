// The spaced-repetition scheduler (docs/PLAN.md F12.1, section 5). Leitner boxes 0 to 5: a right
// answer moves an item up a box, a wrong one sends it back to box 1, and a fast right answer on a
// note item skips a box. The box sets when the item is due again. Pure: callers save the result
// through SrsRepo. FSRS can replace Leitner later behind the same Scheduler interface.
import type { SrsItem } from '../../storage';

/** Days until an item in each box is due again: box 0 is due in the same session. */
export const LEITNER_DAYS = [0, 1, 3, 7, 16, 35] as const;

/** A right answer faster than this on a note item skips a box. */
export const FAST_ANSWER_MS = 2000;

export type Box = SrsItem['box'];
export type ReviewAnswer = { correct: boolean; ms: number };

export interface Scheduler {
  /** The item after one answer: its new box and due date, seen and counted. updatedAt is left to the repository. */
  answer(item: SrsItem, answer: ReviewAnswer, now: Date): SrsItem;
  /** Whether the item's due time has come. */
  isDue(item: SrsItem, now: Date): boolean;
}

const MAX_BOX: Box = 5;

/**
 * When an item in `box` is next due: now for box 0, otherwise the start of the local day that many
 * days ahead. Local calendar days, so a DST change never moves it off midnight.
 */
export function dueAt(box: Box, now: Date): string {
  const days = LEITNER_DAYS[box];
  if (days === 0) return now.toISOString();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).toISOString();
}

function nextBox(item: SrsItem, { correct, ms }: ReviewAnswer): Box {
  if (!correct) return 1;
  const step = item.kind === 'note' && ms < FAST_ANSWER_MS ? 2 : 1;
  return Math.min(MAX_BOX, item.box + step) as Box;
}

export const leitner: Scheduler = {
  answer(item, answer, now) {
    const box = nextBox(item, answer);
    return {
      ...item,
      box,
      due: dueAt(box, now),
      seen: item.seen + 1,
      correct: item.correct + (answer.correct ? 1 : 0),
      lastAt: now.toISOString(),
    };
  },

  isDue(item, now) {
    const due = Date.parse(item.due);
    // An unreadable date can't say "later", so the item comes up rather than being lost.
    return Number.isNaN(due) || due <= now.getTime();
  },
};
