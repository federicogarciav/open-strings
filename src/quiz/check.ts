// Answer checking (docs/PLAN.md section 3: quiz/ holds the question UIs and answer checking).
import { isChoiceQuestion, isTapQuestion, type Question } from '../engine';
import type { FretPos, PitchClass } from '../theory';

/** What the player has given so far. */
export type Response =
  | { kind: 'tap'; positions: FretPos[] }
  | { kind: 'choice'; index: number | null }
  | { kind: 'chips'; notes: PitchClass[] };

export function emptyResponse(q: Question): Response {
  if (isTapQuestion(q)) return { kind: 'tap', positions: [] };
  if (isChoiceQuestion(q)) return { kind: 'choice', index: null };
  return { kind: 'chips', notes: [] };
}

const key = (p: FretPos) => `${p.string}:${p.fret}`;
const sameSet = (a: readonly string[], b: readonly string[]) => {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
};

/** True once there is something to check, so the Check button can be enabled. */
export function canCheck(r: Response): boolean {
  switch (r.kind) {
    case 'tap':
      return r.positions.length > 0;
    case 'choice':
      return r.index !== null;
    case 'chips':
      return r.notes.length > 0;
  }
}

/**
 * Right or wrong. Tap-every questions need every answer spot and nothing else, so a partial answer
 * is wrong; tap-one questions need exactly one spot from the answer. Scales are checked in order,
 * spelling included (A# is not Bb in F major); chords as a set of spelled notes.
 */
export function checkAnswer(q: Question, r: Response): boolean {
  if (isTapQuestion(q)) {
    if (r.kind !== 'tap') return false;
    const tapped = r.positions.map(key);
    const answer = q.answer.map(key);
    if (q.payload.mode === 'any') return new Set(tapped).size === 1 && answer.includes(tapped[0]!);
    return sameSet(tapped, answer);
  }
  if (isChoiceQuestion(q)) return r.kind === 'choice' && r.index === q.answer;
  if (r.kind !== 'chips') return false;
  if (q.type === 'spellScale') return r.notes.join(' ') === q.answer.join(' ');
  return r.notes.length === q.answer.length && sameSet(r.notes, q.answer);
}
