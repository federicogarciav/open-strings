// The practice drills (docs/PLAN.md section 9, drill table; F11.1). The one place that says what
// each drill asks at each level and which Learn lesson opens the level. A level's number is the
// difficulty its generators get, and each generator's defaults for that difficulty follow the drill
// table, so params here only add to them. zod checks this file at build (./schema.ts).
import type { Drill, DrillGenerator, DrillLevel } from './schema';

/** Levels that ask the same generators, each with the generator's own defaults for the level. */
const asking = (
  generators: DrillGenerator[],
  rows: Omit<DrillLevel, 'generators'>[],
): DrillLevel[] => rows.map((row) => ({ ...row, generators }));

const DRILL_CONFIG: Drill[] = [
  {
    id: 'findNote',
    title: 'Find the note',
    summary: 'Tap every place a note lives on the neck.',
    levels: asking(
      [{ generator: 'findNote', params: {} }],
      [
        { level: 1, label: 'Naturals, 1 string, frets 0–5', unlockedBy: '1.5' },
        { level: 2, label: 'Naturals, 1 string, frets 0–12', unlockedBy: '2.2' },
        { level: 3, label: 'Naturals, all strings, frets 0–12', unlockedBy: '3.4' },
        { level: 4, label: 'All notes, all strings, frets 0–12', unlockedBy: '3.5' },
        { level: 5, label: 'All notes, all strings, frets 0–24', unlockedBy: '3.6' },
      ],
    ),
  },
  {
    id: 'nameNote',
    title: 'Name the note',
    summary: 'A dot on the neck: say which note it is.',
    levels: asking(
      [{ generator: 'nameNote', params: {} }],
      [
        { level: 1, label: 'Naturals, 1 string, frets 0–5', unlockedBy: '1.5' },
        { level: 2, label: 'Naturals, 1 string, frets 0–12', unlockedBy: '2.2' },
        { level: 3, label: 'Naturals, all strings, frets 0–12', unlockedBy: '3.4' },
        { level: 4, label: 'All notes, all strings, frets 0–12', unlockedBy: '3.5' },
        { level: 5, label: 'All notes, all strings, frets 0–24', unlockedBy: '3.6' },
      ],
    ),
  },
  {
    id: 'intervals',
    title: 'Intervals',
    summary: 'Build and name interval shapes.',
    levels: asking(
      [
        { generator: 'buildInterval', params: {} },
        { generator: 'nameInterval', params: {} },
      ],
      [
        { level: 1, label: 'Whole and half steps', unlockedBy: '4.1' },
        { level: 2, label: '4ths, 5ths and octaves', unlockedBy: '4.4' },
        { level: 3, label: '3rds and 6ths', unlockedBy: '4.5' },
        // The B string shift is a standard-tuning thing, like the lessons that teach it.
        {
          level: 4,
          label: 'All, without the B string shift',
          unlockedBy: '4.5',
          tuning: 'standard',
        },
        { level: 5, label: 'All, across the B string', unlockedBy: '4.6', tuning: 'standard' },
      ],
    ),
  },
  {
    id: 'scales',
    title: 'Scale patterns',
    summary: 'Fill the gaps in scale shapes.',
    levels: asking(
      [{ generator: 'completeScale', params: {} }],
      [
        { level: 1, label: 'Major scale and minor pentatonic, box 1', unlockedBy: '9.2' },
        { level: 2, label: 'Major, root on 6 and 5', unlockedBy: '9.2' },
        // Major pentatonic comes in with 9.5.
        { level: 3, label: 'Pentatonics, all boxes', unlockedBy: '9.5' },
        { level: 4, label: 'Natural and harmonic minor', unlockedBy: '10.5' },
      ],
    ).concat({
      level: 5,
      label: 'Modes',
      unlockedBy: '10.7',
      // The four modes lesson 10.6 teaches; the generator's level 5 adds Locrian.
      generators: [
        {
          generator: 'completeScale',
          params: { scales: ['dorian', 'phrygian', 'lydian', 'mixolydian'] },
        },
      ],
    }),
  },
  {
    id: 'chordsKeys',
    title: 'Chords and keys',
    summary: 'Spell chords and find them in keys.',
    levels: [
      {
        level: 1,
        label: 'Major triads',
        unlockedBy: '8.1',
        generators: [{ generator: 'spellChord', params: {} }],
      },
      {
        level: 2,
        label: 'Minor and diminished triads',
        unlockedBy: '8.2',
        generators: [{ generator: 'spellChord', params: {} }],
      },
      {
        level: 3,
        label: 'Chords in major keys',
        unlockedBy: '8.4',
        // Relative keys wait for 10.2, so level 4.
        generators: [
          { generator: 'keyQuestion', params: { kinds: ['chordOf', 'numeralOf', 'signature'] } },
        ],
      },
      {
        level: 4,
        label: 'Minor keys',
        unlockedBy: '10.4',
        generators: [{ generator: 'keyQuestion', params: {} }],
      },
      {
        level: 5,
        label: '7th chords and borrowed chords',
        unlockedBy: '12.2',
        generators: [
          { generator: 'spellChord', params: {} },
          { generator: 'keyQuestion', params: {} },
        ],
      },
    ],
  },
  {
    id: 'powerChords',
    title: 'Power chords',
    summary: 'Place power chord shapes by their root.',
    levels: asking(
      [{ generator: 'placeShape', params: {} }],
      [
        { level: 1, label: 'Root on string 6', unlockedBy: '5.2' },
        { level: 2, label: 'Root on string 5', unlockedBy: '5.2' },
        { level: 3, label: 'Root on 6 and 5, every root', unlockedBy: '5.2' },
        { level: 4, label: 'Drop D', unlockedBy: '5.3', tuning: 'dropD' },
        { level: 5, label: 'FACGCE shapes', unlockedBy: '11.5', tuning: 'facgce' },
      ],
    ),
  },
];

export const DRILLS: readonly Drill[] = DRILL_CONFIG;

export const DRILL_IDS: readonly string[] = DRILLS.map((d) => d.id);

export const findDrill = (id: string): Drill | undefined => DRILLS.find((d) => d.id === id);
