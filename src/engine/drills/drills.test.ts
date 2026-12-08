import { describe, expect, it } from 'vitest';
import {
  TUNINGS,
  TUNING_IDS,
  chroma,
  noteAt,
  positionsOf,
  type FretPos,
  type PitchClass,
  type TuningId,
} from '../../theory';
import { GENERATORS, isChoiceQuestion, isTapQuestion, type Question } from '../generators';
import { createRng } from '../rng';
import { DRILLS, DRILL_IDS, findDrill } from './config';
import {
  compareLessonNumbers,
  drillQuestion,
  highestUnlocked,
  levelStates,
  levelTuning,
} from './drills';
import type { Drill, DrillLevel } from './schema';

const QUESTIONS_PER_CASE = 50;

const key = (p: FretPos) => `${p.string}:${p.fret}`;

/**
 * Valid by its own rules: answerable, the answer inside what the question shows, and for the
 * note questions the answer is the note src/theory puts there.
 */
function expectValid(q: Question, tuning: TuningId) {
  expect(q.prompt.length).toBeGreaterThan(0);
  if (isTapQuestion(q)) {
    const { board, mode, reveal } = q.payload;
    expect(board.tuning).toBe(tuning);
    expect(q.answer.length).toBeGreaterThan(0);
    expect(reveal).toHaveLength(q.answer.length);
    expect(new Set(q.answer.map(key)).size).toBe(q.answer.length);
    for (const p of q.answer) {
      expect(board.strings).toContain(p.string);
      expect(p.fret).toBeGreaterThanOrEqual(board.fretRange[0]);
      expect(p.fret).toBeLessThanOrEqual(board.fretRange[1]);
    }
    if (q.type === 'findNote') {
      expect(mode).toBe('all');
      const pc = reveal[0]!.name!;
      const everywhere = positionsOf(pc, TUNINGS[tuning], board.fretRange)
        .filter((p) => board.strings.includes(p.string))
        .map(key)
        .sort();
      expect(q.answer.map(key).sort()).toEqual(everywhere);
    }
  } else if (isChoiceQuestion(q)) {
    const { options } = q.payload;
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(new Set(options).size).toBe(options.length);
    expect(q.answer).toBeGreaterThanOrEqual(0);
    expect(q.answer).toBeLessThan(options.length);
    if (q.type === 'nameNote') {
      const board = q.payload.board!;
      expect(board.tuning).toBe(tuning);
      const shown = board.shown[0]!;
      expect(chroma(options[q.answer] as PitchClass)).toBe(
        chroma(noteAt(TUNINGS[tuning], shown).pc),
      );
    }
  } else {
    expect(q.answer.length).toBeGreaterThan(0);
    for (const pc of q.answer) expect(q.payload.chips).toContain(pc);
  }
}

describe('drill config (section 9 drill table)', () => {
  it('has the six drills of the table, five levels each', () => {
    expect(DRILL_IDS).toEqual([
      'findNote',
      'nameNote',
      'intervals',
      'scales',
      'chordsKeys',
      'powerChords',
    ]);
    for (const drill of DRILLS) {
      expect(drill.levels.map((l) => l.level)).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it.each([
    ['findNote', ['findNote']],
    ['nameNote', ['nameNote']],
    ['intervals', ['buildInterval', 'nameInterval']],
    ['scales', ['completeScale']],
    ['chordsKeys', ['spellChord', 'keyQuestion']],
    ['powerChords', ['placeShape']],
  ])('%s uses %j', (id, generators) => {
    const used = new Set(
      findDrill(id)!.levels.flatMap((l) => l.generators.map((g) => g.generator)),
    );
    expect([...used].sort()).toEqual([...generators].sort());
  });

  it('asks chord spelling first, keys from level 3, and both at level 5', () => {
    const gens = (n: number) =>
      findDrill('chordsKeys')!.levels[n - 1]!.generators.map((g) => g.generator);
    expect(gens(1)).toEqual(['spellChord']);
    expect(gens(2)).toEqual(['spellChord']);
    expect(gens(3)).toEqual(['keyQuestion']);
    expect(gens(4)).toEqual(['keyQuestion']);
    expect([...gens(5)].sort()).toEqual(['keyQuestion', 'spellChord']);
  });

  it('plays power chord levels 4 and 5 in drop D and FACGCE, intervals 4 and 5 in standard, the rest in the current tuning', () => {
    const levels = findDrill('powerChords')!.levels;
    expect(levels.map((l) => l.tuning)).toEqual([
      undefined,
      undefined,
      undefined,
      'dropD',
      'facgce',
    ]);
    // F14.1: the B string shift only exists in standard tuning.
    expect(findDrill('intervals')!.levels.map((l) => l.tuning)).toEqual([
      undefined,
      undefined,
      undefined,
      'standard',
      'standard',
    ]);
    for (const drill of DRILLS.filter((d) => !['powerChords', 'intervals'].includes(d.id))) {
      for (const level of drill.levels) expect(level.tuning).toBeUndefined();
    }
  });

  it('unlocks the first note levels with lesson 1.5, so unit 1 already opens practice', () => {
    expect(findDrill('findNote')!.levels[0]!.unlockedBy).toBe('1.5');
    expect(findDrill('nameNote')!.levels[0]!.unlockedBy).toBe('1.5');
  });

  it('finds no drill for an unknown id', () => {
    expect(findDrill('nope')).toBeUndefined();
  });
});

describe('a level asks only what its lesson has taught (section 9 syllabus)', () => {
  const asked = (id: string, n: number, count = 300) => {
    const level = findDrill(id)!.levels[n - 1]!;
    const rng = createRng(11);
    return Array.from({ length: count }, () => drillQuestion(level, TUNINGS.standard, rng));
  };
  const scalesOf = (qs: Question[]) => new Set(qs.map((q) => q.id.split(':')[3]));

  it('keeps relative keys (10.2) out of chords and keys level 3, opened by 8.4', () => {
    const kinds = new Set(asked('chordsKeys', 3).map((q) => q.id.split(':')[1]));
    expect(kinds).toEqual(new Set(['chordOf', 'numeralOf', 'signature']));
  });

  it('practises the four modes of 10.6 at scales level 5, not Locrian', () => {
    expect(scalesOf(asked('scales', 5))).toEqual(
      new Set(['dorian', 'phrygian', 'lydian', 'mixolydian']),
    );
  });

  it('opens pentatonic boxes with lesson 9.5, where major pentatonic comes in', () => {
    expect(scalesOf(asked('scales', 3))).toContain('majorPent');
    expect(findDrill('scales')!.levels[2]!.unlockedBy).toBe('9.5');
  });

  it('names the major scale, not major pentatonic, at scales level 1', () => {
    expect(scalesOf(asked('scales', 1))).toEqual(new Set(['major', 'minorPent']));
    expect(findDrill('scales')!.levels[0]!.label).toBe('Major scale and minor pentatonic, box 1');
  });
});

describe('every drill x level x tuning generates 50 valid questions (seeded)', () => {
  const cases = DRILLS.flatMap((drill) =>
    drill.levels.flatMap((level) =>
      TUNING_IDS.map((current) => [drill.id, level.level, current, drill, level] as const),
    ),
  );

  it.each(cases)('%s level %i, current tuning %s', (_id, _n, current, _drill, level) => {
    const tuning = levelTuning(level, current);
    const rng = createRng(1234);
    const allowed = new Set(level.generators.map((g) => GENERATORS[g.generator].produces));
    let previous: Question | undefined;
    for (let i = 0; i < QUESTIONS_PER_CASE; i++) {
      const q = drillQuestion(level, TUNINGS[tuning], rng, previous);
      expect(allowed).toContain(q.type);
      expect(q.difficulty).toBe(level.level);
      expectValid(q, tuning);
      previous = q;
    }
  });

  it('is the same for the same seed', () => {
    const level = findDrill('intervals')!.levels[2]!;
    const run = () => {
      const rng = createRng(77);
      return Array.from({ length: 10 }, () => drillQuestion(level, TUNINGS.standard, rng).id);
    };
    expect(run()).toEqual(run());
  });

  it('mixes the generators of a level', () => {
    const level = findDrill('intervals')!.levels[0]!;
    const rng = createRng(5);
    const types = new Set(
      Array.from({ length: 40 }, () => drillQuestion(level, TUNINGS.standard, rng).type),
    );
    expect(types).toEqual(new Set(['buildInterval', 'nameInterval']));
  });

  it('does not ask the same fact twice in a row while it has others', () => {
    const level = findDrill('nameNote')!.levels[0]!;
    const rng = createRng(9);
    let previous = drillQuestion(level, TUNINGS.standard, rng);
    for (let i = 0; i < 200; i++) {
      const q = drillQuestion(level, TUNINGS.standard, rng, previous);
      expect(q.srsItemId ?? q.prompt).not.toBe(previous.srsItemId ?? previous.prompt);
      previous = q;
    }
  });

  it('does not just alternate when two generators share a level of two facts', () => {
    // Intervals level 1 builds and names m2 and M2. Skipping a repeated fact would turn that into
    // m2, M2, m2... so the answer could be read off the question before.
    const level = findDrill('intervals')!.levels[0]!;
    const rng = createRng(42);
    let previous = drillQuestion(level, TUNINGS.standard, rng);
    let repeats = 0;
    for (let i = 0; i < 50; i++) {
      const q = drillQuestion(level, TUNINGS.standard, rng, previous);
      expect(q.type === previous.type && q.srsItemId === previous.srsItemId).toBe(false);
      if (q.srsItemId === previous.srsItemId) repeats++;
      previous = q;
    }
    expect(repeats).toBeGreaterThan(0);
  });

  it('settles for the same fact when the level has nothing else to ask', () => {
    const level: DrillLevel = {
      level: 1,
      label: 'One spot',
      unlockedBy: '1.1',
      generators: [
        {
          generator: 'nameNote',
          params: { strings: [6], frets: [0, 0], naturalsOnly: true, oneString: false },
        },
      ],
    };
    const rng = createRng(3);
    const first = drillQuestion(level, TUNINGS.standard, rng);
    const again = drillQuestion(level, TUNINGS.standard, rng, first);
    expect(again.srsItemId).toBe(first.srsItemId);
  });
});

describe('levelTuning', () => {
  it('is the level tuning when it has one, the current tuning otherwise', () => {
    const [plain, , , dropD] = findDrill('powerChords')!.levels;
    expect(levelTuning(plain!, 'facgce')).toBe('facgce');
    expect(levelTuning(dropD!, 'standard')).toBe('dropD');
    expect(levelTuning(dropD!, 'facgce')).toBe('dropD');
  });
});

describe('lesson numbers', () => {
  it('compare by unit, then lesson, as numbers', () => {
    expect(compareLessonNumbers('1.5', '2.1')).toBeLessThan(0);
    expect(compareLessonNumbers('2.10', '2.9')).toBeGreaterThan(0);
    expect(compareLessonNumbers('10.1', '9.7')).toBeGreaterThan(0);
    expect(compareLessonNumbers('3.4', '3.4')).toBe(0);
  });
});

describe('lock state follows completed lessons', () => {
  const drill: Drill = {
    id: 'findNote',
    title: 'Find the note',
    summary: 'Tap every spot',
    levels: (['1.5', '2.2', '3.4', '3.5', '3.6'] as const).map((unlockedBy, i) => ({
      level: (i + 1) as DrillLevel['level'],
      label: `L${i + 1}`,
      unlockedBy,
      generators: [{ generator: 'findNote', params: {} }],
    })),
  };
  const unlocked = (done: string[]) =>
    levelStates(drill, new Set(done))
      .filter((s) => s.unlocked)
      .map((s) => s.level);

  it('locks every level for a new user', () => {
    expect(unlocked([])).toEqual([]);
    expect(highestUnlocked(drill, new Set())).toBeNull();
  });

  it('opens a level when its lesson is done', () => {
    expect(unlocked(['1.5'])).toEqual([1]);
    expect(unlocked(['1.1', '1.2', '1.3', '1.4', '1.5', '2.1', '2.2'])).toEqual([1, 2]);
    expect(highestUnlocked(drill, new Set(['1.5', '2.2']))).toBe(2);
  });

  it('opens only the levels whose lesson is done, not the ones around it', () => {
    expect(unlocked(['3.4'])).toEqual([3]);
    expect(unlocked(['1.4', '2.1', '2.3'])).toEqual([]);
    expect(highestUnlocked(drill, new Set(['3.5']))).toBe(4);
  });

  it('opens everything when every lesson is done', () => {
    expect(unlocked(['1.5', '2.2', '3.4', '3.5', '3.6'])).toEqual([1, 2, 3, 4, 5]);
  });

  it('says which lesson opens each level', () => {
    expect(levelStates(drill, new Set(['1.5']))).toEqual([
      { level: 1, unlocked: true, unlockedBy: '1.5' },
      { level: 2, unlocked: false, unlockedBy: '2.2' },
      { level: 3, unlocked: false, unlockedBy: '3.4' },
      { level: 4, unlocked: false, unlockedBy: '3.5' },
      { level: 5, unlocked: false, unlockedBy: '3.6' },
    ]);
  });
});
