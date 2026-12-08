import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render, type RenderResult } from 'vitest-browser-react';
import '../index.css';
import {
  QUESTION_TYPES,
  createRng,
  generateQuestion,
  isChoiceQuestion,
  isTapQuestion,
  type GeneratorId,
  type Question,
  type QuestionType,
} from '../engine';
import { TUNINGS, formatNote, type FretPos } from '../theory';
import { MotionProvider } from '../ui';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { QUESTION_COMPONENTS, QuestionView } from '.';

// Audio is mocked at our own AudioEngine interface (docs/PLAN.md section 10), never at Tone.
const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../audio', () => ({ useAudio: () => engine }));

beforeEach(() => {
  engine.playNote.mockClear();
  engine.playNotes.mockClear();
});

/** One small, known question per type, so the right and wrong answers are easy to give. */
const CASES: Record<QuestionType, [GeneratorId, Record<string, unknown>]> = {
  // Two strings, 12 frets: at least two spots, so a partial answer is possible.
  findNote: ['findNote', { strings: [5, 6], frets: [0, 12], naturalsOnly: true, oneString: false }],
  nameNote: ['nameNote', { strings: [6], frets: [0, 3] }],
  buildInterval: ['buildInterval', { intervals: ['P5'], strings: [5, 6], frets: [0, 5] }],
  nameInterval: ['nameInterval', { intervals: ['M3'], strings: [5, 6], frets: [0, 5] }],
  completeScale: [
    'completeScale',
    { scales: ['minorPent'], roots: ['A'], boxes: [1], gaps: [2, 2] },
  ],
  spellScale: ['spellScale', { scales: ['major'], roots: ['G'], distractors: 1 }],
  spellChord: ['spellChord', { roots: ['A'], qualities: ['min'], distractors: 2 }],
  keyQuestion: ['keyQuestion', { kinds: ['chordOf'], tonics: ['G'] }],
  placeShape: ['placeShape', { roots: ['G'], rootStrings: [6], frets: [0, 7] }],
  multipleChoice: [
    'multipleChoice',
    {
      prompt: 'How many letters are in the musical alphabet?',
      options: ['7', '12', '5'],
      answer: 0,
    },
  ],
};

function questionOf(type: QuestionType): Question {
  const [id, params] = CASES[type];
  const q = generateQuestion(id, params, TUNINGS.standard, createRng(7), 2);
  expect(q.type).toBe(type);
  return q;
}

const cell = (screen: RenderResult, p: FretPos) =>
  screen.getByRole('button', { name: `String ${p.string}, fret ${p.fret}`, exact: true });

/** A cell on the board that is not part of the answer. */
function wrongCell(q: Question): FretPos {
  if (!isTapQuestion(q)) throw new Error(q.type);
  const [from, to] = q.payload.board.fretRange;
  const taken = new Set(
    [...q.answer, ...q.payload.board.shown].map((p) => `${p.string}:${p.fret}`),
  );
  for (let string = 1; string <= 6; string++)
    for (let fret = from; fret <= to; fret++)
      if (!taken.has(`${string}:${fret}`)) return { string, fret };
  throw new Error('no free cell');
}

/** Gives a right or wrong answer and, unless told not to, checks it. */
async function answer(screen: RenderResult, q: Question, right: boolean, check = true) {
  if (isTapQuestion(q)) {
    if (q.payload.mode === 'all') {
      // Wrong = every right spot but one: a partial answer must not count.
      if (!right) expect(q.answer.length).toBeGreaterThan(1);
      const spots = right ? q.answer : q.answer.slice(0, -1);
      for (const p of spots) await cell(screen, p).click();
    } else {
      await cell(screen, right ? q.answer[0]! : wrongCell(q)).click();
    }
  } else if (isChoiceQuestion(q)) {
    const index = right ? q.answer : (q.answer + 1) % q.payload.options.length;
    await screen.getByRole('radio', { name: q.payload.options[index]!, exact: true }).click();
  } else if (q.type === 'spellScale') {
    // Wrong = the right notes with the first two swapped.
    const order = right ? q.answer : [q.answer[1]!, q.answer[0]!, ...q.answer.slice(2)];
    for (const pc of order)
      await screen.getByRole('button', { name: `Add ${pc}`, exact: true }).click();
  } else {
    // Wrong = all chord tones but one: a partial set must not count.
    if (!right) expect(q.answer.length).toBeGreaterThan(1);
    const notes = right ? q.answer : q.answer.slice(0, -1);
    for (const pc of notes) await screen.getByRole('button', { name: pc, exact: true }).click();
  }
  if (check) await screen.getByRole('button', { name: 'Check' }).click();
}

/** Every note the audio mock played, as "C4"-style names. */
const played = () => [
  ...engine.playNotes.mock.calls.flatMap(([ns]) => ns.map(formatNote)),
  ...engine.playNote.mock.calls.map(([n]) => formatNote(n)),
];
const clearAudio = () => {
  engine.playNote.mockClear();
  engine.playNotes.mockClear();
};

async function renderQuestion(q: Question, motion: 'full' | 'reduced' = 'full') {
  const onAnswered = vi.fn();
  const onContinue = vi.fn();
  const screen = await render(
    <MotionProvider reduceMotion={motion === 'reduced'}>
      <QuestionView question={q} onAnswered={onAnswered} onContinue={onContinue} />
    </MotionProvider>,
  );
  return { screen, onAnswered, onContinue };
}

describe('one component per question type', () => {
  it('has a component for each of the 10 types', () => {
    expect(Object.keys(QUESTION_COMPONENTS).sort()).toEqual([...QUESTION_TYPES].sort());
  });
});

describe.each(QUESTION_TYPES)('%s', (type) => {
  it('a right answer is correct: green pulse and the note sound', async () => {
    const q = questionOf(type);
    const { screen, onAnswered, onContinue } = await renderQuestion(q);
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
    await answer(screen, q, true, false);
    // Taps on the neck play their own notes: only what Check plays counts here.
    clearAudio();
    await screen.getByRole('button', { name: 'Check' }).click();

    const status = screen.getByRole('status');
    await expect.element(status.getByText('Correct', { exact: true })).toBeVisible();
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(onAnswered.mock.calls[0]![0]).toMatchObject({ correct: true });
    const feedback = screen.getByTestId('feedback').element();
    expect(feedback.getAttribute('data-result')).toBe('correct');
    expect(getComputedStyle(feedback).animationName).toBe('pulse-once');

    if (q.sound) expect(played()).toEqual(q.sound.notes);

    await screen.getByRole('button', { name: 'Continue' }).click();
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('a wrong answer shakes and shows the right answer', async () => {
    const q = questionOf(type);
    const { screen, onAnswered } = await renderQuestion(q);
    await answer(screen, q, false, false);
    clearAudio();
    await screen.getByRole('button', { name: 'Check' }).click();
    // No success sound for a wrong answer.
    expect(played()).toEqual([]);

    const status = screen.getByRole('status');
    await expect.element(status.getByText('Not quite.', { exact: true })).toBeVisible();
    expect(onAnswered.mock.calls[0]![0]).toMatchObject({ correct: false });
    const body = screen.getByTestId('question-body').element();
    expect(body.getAttribute('data-result')).toBe('wrong');
    expect(getComputedStyle(body).animationName).toBe('shake');

    if (isTapQuestion(q)) {
      // Every right spot is drawn on the board.
      for (const p of q.answer) {
        const marker = document.querySelector(
          `[data-marker][data-string-pos="${p.string}"][data-fret-pos="${p.fret}"]`,
        );
        expect(marker, `marker at ${p.string}:${p.fret}`).not.toBeNull();
      }
    } else if (isChoiceQuestion(q)) {
      const text = `Answer: ${q.payload.options[q.answer]}`;
      await expect.element(status.getByText(text, { exact: true })).toBeVisible();
    } else {
      const text = `Answer: ${q.answer.join(' ')}`;
      await expect.element(status.getByText(text, { exact: true })).toBeVisible();
    }
    // Nothing more to change once checked.
    await expect.element(screen.getByRole('button', { name: 'Continue' })).toBeVisible();
  });

  it('is labelled for screen readers by its prompt', async () => {
    const q = questionOf(type);
    const { screen } = await renderQuestion(q);
    await expect.element(screen.getByRole('heading', { name: q.prompt })).toBeVisible();
    const region = screen.getByRole('group', {
      name: new RegExp(`^${q.prompt.replace(/[.?()]/g, '\\$&')}`),
    });
    await expect.element(region.first()).toBeVisible();
  });

  it('keeps every control at 44 px and the Check button pinned to the bottom at 390 px', async () => {
    const q = questionOf(type);
    const { screen } = await renderQuestion(q);
    const root = screen.container;
    expect(countTapTargets(root)).toBeGreaterThan(0);
    expect(smallTapTargets(root)).toEqual([]);
    const check = screen.getByRole('button', { name: 'Check' }).element().getBoundingClientRect();
    expect(check.bottom).toBeGreaterThan(window.innerHeight - 40);
    expect(check.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(check.width).toBeGreaterThan(300);
  });
});

describe('motion', () => {
  it('skips the shake and the pulse when motion is reduced', async () => {
    const q = questionOf('multipleChoice');
    const { screen } = await renderQuestion(q, 'reduced');
    await answer(screen, q, false);
    expect(getComputedStyle(screen.getByTestId('question-body').element()).animationName).toBe(
      'none',
    );
    const q2 = questionOf('nameNote');
    const second = await renderQuestion(q2, 'reduced');
    await answer(second.screen, q2, true);
    const feedbacks = document.querySelectorAll('[data-testid="feedback"]');
    expect(getComputedStyle(feedbacks[feedbacks.length - 1]!).animationName).toBe('none');
  });
});

describe('details', () => {
  it('placeShape draws the whole shape at the tapped root when right', async () => {
    const q = questionOf('placeShape');
    if (q.type !== 'placeShape') throw new Error(q.type);
    const { screen } = await renderQuestion(q);
    await answer(screen, q, true);
    for (const m of q.payload.shapes![0]!) {
      const marker = document.querySelector(
        `[data-marker][data-string-pos="${m.string}"][data-fret-pos="${m.fret}"]`,
      );
      expect(marker, `shape note at ${m.string}:${m.fret}`).not.toBeNull();
    }
  });

  // C5: a 5th above E5 sits on the very cell E5's own 5th is drawn on.
  it('placeShape moves: one marker a cell when the new root lands on the chord shown', async () => {
    const q = generateQuestion(
      'placeShape',
      {
        roots: ['E'],
        fromStrings: [6],
        rootStrings: [6, 5],
        frets: [0, 5],
        moves: [{ interval: 'P5', direction: 'up' }],
      },
      TUNINGS.standard,
      createRng(1),
      1,
    );
    const at = (string: number, fret: number) => [
      ...document.querySelectorAll<SVGElement>(
        `[data-marker][data-string-pos="${string}"][data-fret-pos="${fret}"]`,
      ),
    ];
    const { screen } = await renderQuestion(q);
    expect([at(6, 0), at(5, 2), at(4, 2)].map((m) => m.length)).toEqual([1, 1, 1]);

    await cell(screen, { string: 5, fret: 2 }).click();
    // The tap rings the note without hiding which degree it is.
    expect(at(5, 2).map((m) => [m.dataset.degree, m.dataset.variant])).toEqual([['5', 'outline']]);

    await screen.getByRole('button', { name: 'Check' }).click();
    await expect
      .element(screen.getByRole('status').getByText('Correct', { exact: true }))
      .toBeVisible();
    // The new chord's root wins the shared cell. What is left of the old chord fades.
    expect(at(5, 2).map((m) => [m.dataset.degree, m.dataset.variant])).toEqual([['1', 'filled']]);
    const variants = (cells: [number, number][]) =>
      cells.map(([string, fret]) => at(string, fret).map((m) => m.dataset.variant));
    expect(
      variants([
        [6, 0],
        [4, 2],
      ]),
    ).toEqual([['ghost'], ['ghost']]);
    expect(
      variants([
        [4, 4],
        [3, 4],
      ]),
    ).toEqual([['filled'], ['filled']]);
  });

  it('a wrong tap on a note the question shows keeps its degree', async () => {
    const q = questionOf('buildInterval');
    if (q.type !== 'buildInterval') throw new Error(q.type);
    const root = q.payload.board.shown[0]!;
    const { screen } = await renderQuestion(q);
    await cell(screen, root).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    const markers = document.querySelectorAll<SVGElement>(
      `[data-marker][data-string-pos="${root.string}"][data-fret-pos="${root.fret}"]`,
    );
    expect([...markers].map((m) => [m.dataset.degree, m.dataset.variant])).toEqual([
      ['1', 'ghost'],
    ]);
  });

  it('a wrong tap on a note of the revealed shape draws that cell once', async () => {
    const q = generateQuestion(
      'placeShape',
      {
        roots: ['G'],
        rootStrings: [6],
        frets: [0, 5],
        moves: [{ interval: 'M2', direction: 'down' }],
      },
      TUNINGS.standard,
      createRng(1),
      1,
    );
    const { screen } = await renderQuestion(q);
    // The answer is F5 with its root at 6:1, so 5:3 is its 5th.
    await cell(screen, { string: 5, fret: 3 }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    const markers = document.querySelectorAll<SVGElement>(
      '[data-marker][data-string-pos="5"][data-fret-pos="3"]',
    );
    expect([...markers].map((m) => [m.dataset.degree, m.dataset.variant])).toEqual([
      ['5', 'filled'],
    ]);
  });

  it('keeps the given note solid after Check when there is no chord to move', async () => {
    const q = questionOf('buildInterval');
    if (q.type !== 'buildInterval') throw new Error(q.type);
    const root = q.payload.board.shown[0]!;
    const { screen } = await renderQuestion(q);
    await answer(screen, q, true);
    const marker = document.querySelector<SVGElement>(
      `[data-marker][data-string-pos="${root.string}"][data-fret-pos="${root.fret}"]`,
    )!;
    expect(marker.dataset.variant).not.toBe('ghost');
  });

  it('spellScale: tapping a placed chip takes it back', async () => {
    const q = questionOf('spellScale');
    if (q.type !== 'spellScale') throw new Error(q.type);
    const { screen } = await renderQuestion(q);
    await screen.getByRole('button', { name: `Add ${q.answer[0]}`, exact: true }).click();
    await screen.getByRole('button', { name: `Remove ${q.answer[0]}`, exact: true }).click();
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
    await expect
      .element(screen.getByRole('button', { name: `Add ${q.answer[0]}`, exact: true }))
      .toBeVisible();
  });

  it('spellChord: tapping a chip twice deselects it', async () => {
    const q = questionOf('spellChord');
    if (q.type !== 'spellChord') throw new Error(q.type);
    const { screen } = await renderQuestion(q);
    const chip = screen.getByRole('button', { name: q.answer[0]!, exact: true });
    await chip.click();
    await expect.element(chip).toHaveAttribute('aria-pressed', 'true');
    await chip.click();
    await expect.element(chip).toHaveAttribute('aria-pressed', 'false');
  });

  it('findNote: tapping a cell twice clears it, and only the full set is right', async () => {
    const q = questionOf('findNote');
    if (!isTapQuestion(q)) throw new Error(q.type);
    const { screen, onAnswered } = await renderQuestion(q);
    const extra = wrongCell(q);
    await cell(screen, extra).click();
    await cell(screen, extra).click();
    for (const p of q.answer) await cell(screen, p).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    expect(onAnswered.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('keyFromNotes shows the notes to read', async () => {
    const q = generateQuestion('keyFromNotes', {}, TUNINGS.standard, createRng(3), 1);
    if (q.type !== 'keyQuestion') throw new Error(q.type);
    const { screen } = await renderQuestion(q);
    const notes = screen.getByRole('list', { name: 'Notes' });
    for (const pc of q.payload.notes!)
      await expect.element(notes.getByText(pc, { exact: true })).toBeVisible();
  });

  it('the same question shown again starts with a clean slate', async () => {
    const q1 = questionOf('multipleChoice');
    const again = { ...q1 };
    const { screen } = await renderQuestion(q1);
    await answer(screen, q1, false);
    screen.rerender(<QuestionView question={again} />);
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
    await expect.element(screen.getByRole('radio', { name: '7', exact: true })).toBeEnabled();
  });

  it('a new question starts with a clean slate', async () => {
    const q1 = questionOf('multipleChoice');
    const q2 = generateQuestion('enharmonic', {}, TUNINGS.standard, createRng(1), 1);
    const { screen } = await renderQuestion(q1);
    await answer(screen, q1, true);
    screen.rerender(<QuestionView question={q2} />);
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
    expect(screen.container.querySelector('[data-testid="feedback"]')).toBeNull();
  });
});

describe('nameNote never shows its answer', () => {
  const openNames = () =>
    [...document.querySelectorAll('[data-open-label]')].map((l) => l.textContent);
  const nameNoteAt = (frets: [number, number]) =>
    generateQuestion(
      'nameNote',
      { strings: [6], frets, naturalsOnly: false },
      TUNINGS.standard,
      createRng(3),
      2,
    );

  it.each([
    [0, [0, 0]],
    [12, [12, 12]],
  ] as const)(
    'hides the open-string names when the dot is on fret %i, which has the same name',
    async (_, frets) => {
      const q = nameNoteAt([...frets]);
      if (!isChoiceQuestion(q)) throw new Error(q.type);
      await renderQuestion(q);
      await expect.poll(() => openNames()).toHaveLength(6);
      expect(openNames().every((name) => name === '')).toBe(true);
      // Nor do screen readers hear it: not on the dot, not in the board's name.
      const answer = q.payload.options[q.answer]!;
      const heard = [...document.querySelectorAll('[aria-label]')].map((e) =>
        e.getAttribute('aria-label')!,
      );
      expect(heard).toContain(`string 6, fret ${frets[0]}`);
      for (const text of heard) {
        expect(text).not.toMatch(new RegExp(`(^|[^A-Za-z#])${answer}([^A-Za-z#b]|$)`));
      }
    },
  );

  it('keeps them elsewhere, to count up from', async () => {
    await renderQuestion(nameNoteAt([3, 3]));
    await expect.poll(() => openNames()).toEqual(['E', 'B', 'G', 'D', 'A', 'E']);
  });
});

describe('the board in view', () => {
  afterEach(async () => {
    await page.viewport(390, 844);
  });

  const markerAt = (p: FretPos) =>
    document.querySelector(
      `[data-marker][data-string-pos="${p.string}"][data-fret-pos="${p.fret}"]`,
    );

  it('in portrait, opens the neck where the shown note is', async () => {
    // A note high on a 0-12 board: the portrait window would open on the low frets.
    const q = [...Array(60).keys()]
      .map((seed) =>
        generateQuestion(
          'nameNote',
          { strings: [6], frets: [0, 12] },
          TUNINGS.standard,
          createRng(seed),
          2,
        ),
      )
      .find((x) => isChoiceQuestion(x) && x.payload.board!.shown[0]!.fret >= 10);
    if (!q || !isChoiceQuestion(q)) throw new Error('no high note in 60 seeds');
    await renderQuestion(q);
    const scroller = document.querySelector('[data-testid="fretboard-scroll"]')!;
    const view = scroller.getBoundingClientRect();
    await expect
      .poll(() => {
        const dot = markerAt(q.payload.board!.shown[0]!)!.getBoundingClientRect();
        return dot.left >= view.left && dot.right <= view.right;
      })
      .toBe(true);
  });

  it('placeShape shows the whole shape at a root near the top of the board', async () => {
    const q = generateQuestion(
      'placeShape',
      { roots: ['E'], rootStrings: [6], frets: [0, 12] },
      TUNINGS.standard,
      createRng(1),
      1,
    );
    const { screen } = await renderQuestion(q);
    await cell(screen, { string: 6, fret: 12 }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect
      .element(screen.getByRole('status').getByText('Correct', { exact: true }))
      .toBeVisible();
    for (const p of [
      { string: 6, fret: 12 },
      { string: 5, fret: 14 },
      { string: 4, fret: 14 },
    ]) {
      expect(markerAt(p), `shape note at ${p.string}:${p.fret}`).not.toBeNull();
    }
  });

  it('in portrait, shows the whole moved chord after Check', async () => {
    const q = generateQuestion(
      'placeShape',
      {
        roots: ['E'],
        fromStrings: [6],
        rootStrings: [6, 5],
        frets: [0, 5],
        moves: [{ interval: 'P4', direction: 'up' }],
      },
      TUNINGS.standard,
      createRng(1),
      1,
    );
    const { screen } = await renderQuestion(q);
    // The other right spot, A at 6:5, whose chord reaches fret 7: past where the board opened.
    await cell(screen, { string: 6, fret: 5 }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect
      .element(screen.getByRole('status').getByText('Correct', { exact: true }))
      .toBeVisible();
    await expect
      .poll(() => {
        const view = document
          .querySelector('[data-testid="fretboard-scroll"]')!
          .getBoundingClientRect();
        return [
          { string: 6, fret: 5 },
          { string: 5, fret: 7 },
          { string: 4, fret: 7 },
        ].filter((p) => {
          const dot = markerAt(p)!.getBoundingClientRect();
          return dot.left < view.left || dot.right > view.right;
        });
      })
      .toEqual([]);
  });

  it('in landscape, shows the whole neck with nothing over it', async () => {
    await page.viewport(844, 390);
    const q = questionOf('findNote');
    const { screen } = await renderQuestion(q);
    const scroller = document.querySelector<HTMLElement>('[data-testid="fretboard-scroll"]')!;
    // Frets 0 to 12 at once, as everywhere else in landscape.
    await expect.poll(() => scroller.scrollWidth <= scroller.clientWidth + 1).toBe(true);
    // The Check bar sits below the board, not on top of its low strings.
    const board = document.querySelector('[data-testid="fretboard"]')!.getBoundingClientRect();
    const check = screen.getByRole('button', { name: 'Check' }).element().getBoundingClientRect();
    expect(check.top).toBeGreaterThanOrEqual(board.bottom);
  });
});
