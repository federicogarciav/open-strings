// Which SRS items come up (docs/PLAN.md F12.3, section 5): a review asks every due item, then the
// weakest of the rest, up to 15; the refill round asks the strongest. Only items of the tuning
// played now count: a note on FACGCE's low string is a different fact from the same fret in
// standard. Pure, and free of the practice code, so the lesson session can use it too.
import type { SrsItem } from '../../storage';
import type { TuningId } from '../../theory';
import { itemTuning, parseItemId } from './items';
import { leitner } from './scheduler';

/** Section 5: a review fills up to this many items. */
export const REVIEW_SIZE = 15;
/** The refill round asks items from this box up: learned at least once in a review. */
export const REFILL_MIN_BOX = 1;

/** Items that can come up in this tuning: readable ids, and notes and shapes of this tuning. */
function inTuning(items: readonly SrsItem[], tuning: TuningId): SrsItem[] {
  return items.filter((i) => {
    if (parseItemId(i.id) === null) return false;
    const own = itemTuning(i.id);
    return own === null || own === tuning;
  });
}

/** Share answered right, 0 to 1; 0 for an item never answered. */
const accuracy = (i: SrsItem) => (i.seen === 0 ? 0 : i.correct / i.seen);
const dueTime = (i: SrsItem) => {
  const t = Date.parse(i.due);
  return Number.isNaN(t) ? -Infinity : t;
};

/** How many items are due now in this tuning: the number on the Practice tab. */
export function dueCount(items: readonly SrsItem[], tuning: TuningId, now: Date): number {
  return inTuning(items, tuning).filter((i) => leitner.isDue(i, now)).length;
}

/** What a review asks, in order: due items (oldest first), then the weakest, up to `size`. */
export function reviewItems(
  items: readonly SrsItem[],
  tuning: TuningId,
  now: Date,
  size: number = REVIEW_SIZE,
): SrsItem[] {
  const pool = inTuning(items, tuning);
  const due = pool.filter((i) => leitner.isDue(i, now)).sort((a, b) => dueTime(a) - dueTime(b));
  const weakest = pool
    .filter((i) => !leitner.isDue(i, now))
    .sort(
      (a, b) =>
        accuracy(a) - accuracy(b) || a.box - b.box || dueTime(a) - dueTime(b) || cmp(a.id, b.id),
    );
  return [...due, ...weakest].slice(0, size);
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The refill round's picks: the strongest items answered right at least once, up to `size`. */
export function refillItems(items: readonly SrsItem[], tuning: TuningId, size: number): SrsItem[] {
  return inTuning(items, tuning)
    .filter((i) => i.box >= REFILL_MIN_BOX && i.correct > 0)
    .sort((a, b) => b.box - a.box || accuracy(b) - accuracy(a) || cmp(a.id, b.id))
    .slice(0, size);
}
