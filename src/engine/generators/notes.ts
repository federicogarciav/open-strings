// findNote, nameNote and findOctave: where notes live on the neck (units 1 to 3).
import { z } from 'zod';
import {
  chroma,
  formatNote,
  midiAt,
  noteAt,
  positionsOf,
  spellChroma,
  type FretPos,
  type FretRange,
  type PitchClass,
  type Tuning,
} from '../../theory';
import { pick, type Rng } from '../rng';
import {
  ALL_STRINGS,
  NATURAL_NAMES,
  accidentalsSchema,
  arp,
  cellsIn,
  compact,
  fretSchema,
  fretsSchema,
  fretsText,
  isNatural,
  isNaturalChroma,
  noteNames,
  pitchClassSchema,
  posKey,
  sortStrings,
  spelledAt,
  stringsSchema,
  stringsText,
  timeLimitSchema,
  withDistractors,
  type Generator,
} from './common';
import type { Board, Difficulty } from './types';

const noteParams = z.strictObject({
  strings: stringsSchema,
  frets: fretsSchema,
  /**
   * Ask only about notes on these frets (the dotted ones, say). The board and findNote's answer
   * still cover all of `frets`.
   */
  onlyFrets: z.array(fretSchema).min(1).optional(),
  naturalsOnly: z.boolean(),
  /** Ask only about sharps and flats. Needs `naturalsOnly: false`, or there is nothing to ask. */
  accidentalsOnly: z.boolean().optional(),
  /** Ask about one of `strings` per question (drill levels 1 and 2). */
  oneString: z.boolean(),
  accidentals: accidentalsSchema,
  timeLimitMs: timeLimitSchema,
});
type NoteParams = z.infer<typeof noteParams>;

/** Section 9 drill table, "Find the note" and "Name the note". */
function noteLadder(d: Difficulty): Partial<NoteParams> {
  const base = { strings: ALL_STRINGS, accidentals: 'auto' as const };
  switch (d) {
    case 1:
      return { ...base, oneString: true, frets: [0, 5], naturalsOnly: true };
    case 2:
      return { ...base, oneString: true, frets: [0, 12], naturalsOnly: true };
    case 3:
      return { ...base, oneString: false, frets: [0, 12], naturalsOnly: true };
    case 4:
      return { ...base, oneString: false, frets: [0, 12], naturalsOnly: false };
    case 5:
      return { ...base, oneString: false, frets: [0, 24], naturalsOnly: false, timeLimitMs: 5000 };
  }
}

const NO_NOTE = 'No note to ask about in this window';

/** Cells on the strings that hold a note the params allow. */
const askable = (t: Tuning, strings: readonly number[], p: NoteParams): FretPos[] =>
  cellsIn(strings, p.frets).filter(
    (pos) =>
      (p.onlyFrets?.includes(pos.fret) ?? true) &&
      (!p.naturalsOnly || isNaturalChroma(midiAt(t, pos))) &&
      (!p.accidentalsOnly || !isNaturalChroma(midiAt(t, pos))),
  );

/** The strings this question is about: all of them, or one that has something to ask. */
function questionStrings(t: Tuning, p: NoteParams, rng: Rng): number[] {
  const strings = sortStrings(p.strings);
  if (!p.oneString) return strings;
  const usable = strings.filter((s) => askable(t, [s], p).length > 0);
  if (usable.length === 0) throw new Error(NO_NOTE);
  return [pick(rng, usable)];
}

const board = (t: Tuning, strings: number[], frets: FretRange, labels: Board['labels']): Board => ({
  tuning: t.id,
  fretRange: frets,
  strings,
  shown: [],
  labels,
});

/** findNote can also be told which note to ask for (unit 3: every C on the neck). */
const findParams = noteParams.extend({ note: pitchClassSchema.optional() });
type FindParams = z.infer<typeof findParams>;

/** The cells that hold the note asked for; all of them when none is named. */
const holding = (t: Tuning, cells: FretPos[], note: PitchClass | undefined): FretPos[] =>
  note === undefined ? cells : cells.filter((pos) => chroma(noteAt(t, pos).pc) === chroma(note));

export const findNote: Generator<FindParams> = {
  id: 'findNote',
  produces: 'findNote',
  schema: findParams,
  defaults: noteLadder,
  generate(p, t, rng, difficulty) {
    // One string per question must be one that has the named note.
    const among = p.oneString
      ? p.strings.filter((s) => holding(t, askable(t, [s], p), p.note).length > 0)
      : p.strings;
    const strings = questionStrings(t, { ...p, strings: among }, rng);
    const cells = holding(t, askable(t, strings, p), p.note);
    if (cells.length === 0) throw new Error(NO_NOTE);
    const chromas = [...new Set(cells.map((pos) => chroma(noteAt(t, pos).pc)))].sort(
      (a, b) => a - b,
    );
    const pc = p.note ?? spellChroma(pick(rng, chromas), { accidentals: p.accidentals });
    const answer = positionsOf(pc, t, p.frets).filter((pos) => strings.includes(pos.string));
    const [lowest] = [...answer].sort((a, b) => midiAt(t, a) - midiAt(t, b));
    return compact({
      id: `findNote:${t.id}:${pc}:s${strings.join('')}:f${p.frets.join('-')}`,
      type: 'findNote' as const,
      prompt: `Tap every ${pc} on ${stringsText(strings)}, ${fretsText(p.frets)}.`,
      payload: {
        board: board(t, strings, p.frets, 'names'),
        mode: 'all' as const,
        reveal: answer.map((pos) => ({ ...pos, name: pc })),
      },
      answer,
      difficulty,
      sound: arp([spelledAt(t, lowest!, pc)]),
      timeLimitMs: p.timeLimitMs,
    });
  },
};

export const nameNote: Generator<NoteParams> = {
  id: 'nameNote',
  produces: 'nameNote',
  schema: noteParams,
  defaults: noteLadder,
  generate(p, t, rng, difficulty) {
    const strings = questionStrings(t, p, rng);
    const cells = askable(t, strings, p);
    if (cells.length === 0) throw new Error(NO_NOTE);
    const pos = pick(rng, cells);
    const note = noteAt(t, pos, { accidentals: p.accidentals });
    // Options come from the same kind of note as the answer, or the odd one out gives it away.
    const pool = p.naturalsOnly
      ? NATURAL_NAMES
      : noteNames(p.accidentals).filter((n) => !p.accidentalsOnly || !isNatural(n));
    const { options, answer } = withDistractors<PitchClass>(rng, note.pc, pool, chroma);
    return compact({
      id: `nameNote:${t.id}:${posKey(pos)}:${options.join('|')}`,
      type: 'nameNote' as const,
      prompt: 'Which note is this?',
      payload: {
        options,
        board: {
          ...board(t, strings, p.frets, 'none'),
          shown: [{ string: pos.string, fret: pos.fret }],
        },
      },
      answer,
      srsItemId: `note:${t.id}:${posKey(pos)}`,
      difficulty,
      sound: { notes: [formatNote(note)], mode: 'arp' as const },
      timeLimitMs: p.timeLimitMs,
    });
  },
};

const octaveParams = noteParams.omit({ oneString: true, onlyFrets: true, accidentalsOnly: true });
type OctaveParams = z.infer<typeof octaveParams>;

/** The octave shape on the low strings first, then the whole neck (B-string shift), then sharps. */
function octaveLadder(d: Difficulty): Partial<OctaveParams> {
  const base = { accidentals: 'auto' as const };
  switch (d) {
    case 1:
      return { ...base, strings: [4, 5, 6], frets: [0, 7], naturalsOnly: true };
    case 2:
      return { ...base, strings: [4, 5, 6], frets: [0, 12], naturalsOnly: true };
    case 3:
      return { ...base, strings: ALL_STRINGS, frets: [0, 12], naturalsOnly: true };
    case 4:
      return { ...base, strings: ALL_STRINGS, frets: [0, 12], naturalsOnly: false };
    case 5:
      return {
        ...base,
        strings: ALL_STRINGS,
        frets: [0, 24],
        naturalsOnly: false,
        timeLimitMs: 5000,
      };
  }
}

export const findOctave: Generator<OctaveParams> = {
  id: 'findOctave',
  produces: 'findNote',
  schema: octaveParams,
  defaults: octaveLadder,
  generate(p, t, rng, difficulty) {
    const strings = sortStrings(p.strings);
    const cells = askable(t, strings, { ...p, oneString: false });
    const octavesOf = (pos: FretPos) =>
      positionsOf(noteAt(t, pos).pc, t, p.frets).filter(
        (o) => strings.includes(o.string) && Math.abs(midiAt(t, o) - midiAt(t, pos)) === 12,
      );
    const withOctave = cells.filter((pos) => octavesOf(pos).length > 0);
    if (withOctave.length === 0) throw new Error('No note with an octave in this window');
    const shown = pick(rng, withOctave);
    const pc = spellChroma(midiAt(t, shown), { accidentals: p.accidentals });
    const answer = octavesOf(shown);
    return compact({
      id: `findOctave:${t.id}:${posKey(shown)}:s${strings.join('')}:f${p.frets.join('-')}`,
      type: 'findNote' as const,
      // Name the strings when some are left out, so a player never taps an octave not asked for.
      prompt: `Tap every ${pc} one octave above or below this one${strings.length < 6 ? `, on ${stringsText(strings)}` : ''}.`,
      payload: {
        board: {
          ...board(t, strings, p.frets, 'names'),
          shown: [{ ...shown, degree: '1', name: pc }],
        },
        mode: 'all' as const,
        reveal: answer.map((pos) => ({ ...pos, degree: '1', name: pc })),
      },
      answer,
      difficulty,
      sound: arp([shown, ...answer].map((pos) => spelledAt(t, pos, pc))),
      timeLimitMs: p.timeLimitMs,
    });
  },
};
