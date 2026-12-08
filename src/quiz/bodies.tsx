// The four ways to answer: tap the neck, choose an option, put chips in order, pick chips.
import { useId, type ReactNode } from 'react';
import type {
  BoardMarker,
  ChoiceQuestion,
  Question,
  SpellChordQuestion,
  SpellScaleQuestion,
  TapQuestion,
} from '../engine';
import { Fretboard, type FretMarker } from '../fretboard';
import {
  TUNINGS,
  noteAt,
  openNote,
  samePitchClass,
  type FretPos,
  type FretRange,
  type PitchClass,
  type Tuning,
} from '../theory';
import { Chip } from '../ui';
import { FOCUS_RING } from '../ui/Button';
import type { Response } from './check';

export type Result = 'correct' | 'wrong' | null;

/** What every question component gets from QuestionView. */
export type BodyProps<Q extends Question> = {
  question: Q;
  response: Response;
  onChange: (response: Response) => void;
  /** null until the player checks. */
  result: Result;
};

const key = (p: FretPos) => `${p.string}:${p.fret}`;

/**
 * The frets to draw and where the board opens: the question's range, widened to every marker (a
 * revealed power chord can run past it), opened on the markers so a narrow portrait window starts
 * where they are.
 */
function view(range: FretRange, markers: readonly FretPos[]) {
  if (markers.length === 0) return { fretRange: range, highlightRange: range };
  const frets = markers.map((m) => m.fret);
  const low = Math.min(...frets);
  const high = Math.max(...frets);
  const fretRange: FretRange = [Math.min(range[0], low), Math.max(range[1], high)];
  const highlightRange: FretRange = [
    Math.max(fretRange[0], low - 1),
    Math.min(fretRange[1], high + 1),
  ];
  return { fretRange, highlightRange };
}
const asMarker = (m: BoardMarker, extra: Partial<FretMarker> = {}): FretMarker => ({
  ...m,
  ...extra,
});

/** One marker a cell, `top` winning: a moved chord can land on the one the question shows. */
function over(base: readonly FretMarker[], top: readonly FretMarker[]): FretMarker[] {
  const taken = new Set(top.map(key));
  return [...base.filter((m) => !taken.has(key(m))), ...top];
}

/** Tap the neck: every spot (findNote, completeScale) or one spot (buildInterval, placeShape). */
export function TapBody({ question: q, response, onChange, result }: BodyProps<TapQuestion>) {
  const { board, mode, reveal, shapes } = q.payload;
  const tapped = response.kind === 'tap' ? response.positions : [];
  const shown = board.shown.map((m) => asMarker(m));
  const answerKeys = new Set(q.answer.map(key));
  let markers = shown;
  // The notes the board opens on.
  let focus: readonly FretPos[] = board.shown;
  // A note drawn again (tapped) keeps what the question says about it.
  const given = (p: FretPos) => shown.find((m) => key(m) === key(p));
  if (result === null) {
    // One-tap questions show the tap as a ring; tap-every questions use the board's own selection.
    if (mode === 'any' && tapped[0]) {
      markers = over(shown, [{ ...given(tapped[0]), ...tapped[0], variant: 'outline' }]);
    }
  } else {
    const pulse = result === 'correct';
    const at = tapped[0] ? q.answer.findIndex((p) => key(p) === key(tapped[0]!)) : -1;
    // placeShape: the whole shape, at the tapped root if it was right, else at the first answer.
    const right = shapes ? (shapes[Math.max(at, 0)] ?? []) : reveal;
    const wrongTaps = tapped
      .filter((p) => !answerKeys.has(key(p)))
      .map((p): FretMarker => ({ ...given(p), ...p, variant: 'ghost' }));
    // A move question shows the chord it starts from: once checked it fades, so the new one reads.
    const before = shapes ? shown.map((m): FretMarker => ({ ...m, variant: 'ghost' })) : shown;
    markers = over(
      over(before, wrongTaps),
      right.map((m) => asMarker(m, { pulse })),
    );
    // A moved chord can sit past the one it came from, so a narrow board opens on the new one.
    focus = shapes && shown.length > 0 ? right : markers;
  }
  const open = result === null;
  // Before checking, open on the given notes (not the player's taps, so the board never jumps).
  const { fretRange } = view(board.fretRange, open ? board.shown : markers);
  const { highlightRange } = view(fretRange, focus);
  return (
    <Fretboard
      // A fresh board once checked: the selection gives way to the answer markers.
      key={open ? 'open' : 'checked'}
      tuning={TUNINGS[board.tuning]}
      fretRange={fretRange}
      highlightRange={highlightRange}
      markers={markers}
      labels={board.labels}
      label={q.prompt}
      interactive={open}
      multiSelect={open && mode === 'all'}
      onSelectionChange={(positions) => onChange({ kind: 'tap', positions })}
      onTap={open && mode === 'any' ? (p) => onChange({ kind: 'tap', positions: [p] }) : undefined}
    />
  );
}

/**
 * A dot on a fret with its open string's name (0, 12, 24) would sit next to that name beside the
 * nut: the answer to "which note is this?" in plain sight.
 */
const namesItsOpenString = (t: Tuning, spots: readonly FretPos[]) =>
  spots.some((p) => samePitchClass(noteAt(t, p).pc, openNote(t, p.string).pc));

/** Choose one option: names, intervals, keys and authored concept checks. */
export function ChoiceBody({
  question: q,
  response,
  onChange,
  result,
  labelledBy,
}: BodyProps<ChoiceQuestion> & { labelledBy: string }) {
  const name = useId();
  const chosen = response.kind === 'choice' ? response.index : null;
  const { board, notes, options } = q.payload;
  return (
    <div className="flex flex-col gap-4">
      {board && (
        <Fretboard
          tuning={TUNINGS[board.tuning]}
          {...view(board.fretRange, board.shown)}
          markers={board.shown.map((m) => asMarker(m))}
          labels={board.labels}
          label={q.prompt}
          interactive={false}
          openNames={
            !(q.type === 'nameNote' && namesItsOpenString(TUNINGS[board.tuning], board.shown))
          }
        />
      )}
      {notes && (
        <ul aria-label="Notes" className="flex flex-wrap gap-2">
          {notes.map((pc) => (
            <li key={pc}>
              <Chip>{pc}</Chip>
            </li>
          ))}
        </ul>
      )}
      <fieldset aria-labelledby={labelledBy} className="flex flex-col gap-2">
        {options.map((option, i) => {
          const isAnswer = result !== null && i === q.answer;
          const isWrongPick = result !== null && i === chosen && i !== q.answer;
          const tone = isAnswer
            ? 'border-success bg-success-bg'
            : isWrongPick
              ? 'border-error bg-surface'
              : chosen === i
                ? 'border-text bg-surface-2'
                : 'border-border bg-surface';
          return (
            <label
              key={option}
              data-option={i}
              className={`relative flex min-h-12 items-center rounded-ui border px-4 text-body font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-text ${tone}`}
            >
              <input
                type="radio"
                name={name}
                checked={chosen === i}
                disabled={result !== null}
                onChange={() => onChange({ kind: 'choice', index: i })}
                className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
              />
              {option}
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}

function NoteButton(props: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      disabled={props.disabled}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-ui border border-border bg-surface px-3.5 text-body font-medium text-text transition-colors duration-150 ease-out disabled:cursor-default ${FOCUS_RING}`}
    >
      {props.children}
    </button>
  );
}

/** Put note chips in order: tap to add, tap a placed chip to take it back. */
export function OrderBody({
  question: q,
  response,
  onChange,
  result,
}: BodyProps<SpellScaleQuestion>) {
  const placed = response.kind === 'chips' ? response.notes : [];
  const pool = q.payload.chips.filter((pc) => !placed.includes(pc));
  const set = (notes: PitchClass[]) => onChange({ kind: 'chips', notes });
  const done = result !== null;
  return (
    <div role="group" aria-label={q.prompt} className="flex flex-col gap-4">
      <ol
        aria-label="Your order"
        className="flex min-h-14 flex-wrap items-center gap-2 rounded-ui border border-dashed border-border p-2"
      >
        {placed.map((pc, i) => (
          <li key={pc}>
            <NoteButton
              label={`Remove ${pc}`}
              disabled={done}
              onClick={() => set(placed.filter((x) => x !== pc))}
            >
              <span className="text-caption text-muted tabular-nums">{i + 1}</span>
              {pc}
            </NoteButton>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {pool.map((pc) => (
          <NoteButton
            key={pc}
            label={`Add ${pc}`}
            disabled={done}
            onClick={() => set([...placed, pc])}
          >
            {pc}
          </NoteButton>
        ))}
      </div>
    </div>
  );
}

/** Pick the notes of a chord, in any order. */
export function PickBody({
  question: q,
  response,
  onChange,
  result,
}: BodyProps<SpellChordQuestion>) {
  const picked = response.kind === 'chips' ? response.notes : [];
  const toggle = (pc: PitchClass) =>
    onChange({
      kind: 'chips',
      notes: picked.includes(pc) ? picked.filter((x) => x !== pc) : [...picked, pc],
    });
  return (
    <div role="group" aria-label={q.prompt} className="flex flex-wrap gap-2">
      {q.payload.chips.map((pc) =>
        result === null ? (
          <Chip key={pc} selected={picked.includes(pc)} onClick={() => toggle(pc)}>
            {pc}
          </Chip>
        ) : (
          <Chip key={pc}>{picked.includes(pc) ? `${pc} (picked)` : pc}</Chip>
        ),
      )}
    </div>
  );
}
