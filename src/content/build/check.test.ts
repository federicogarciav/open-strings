import { describe, expect, it } from 'vitest';
import { checkContent, type ContentFile, type ContentProblem } from './check';

// docs/PLAN.md F8.3: `npm run content:check`. One failing fixture per rule, and a clean unit that
// passes. Files are given as they sit in the repo: content/units/<folder>/...

const DIR = 'content/units/01-alphabet';

function unitYaml(fields: Record<string, string | number> = {}) {
  const all = {
    id: 'u1',
    order: 1,
    title: 'The musical alphabet',
    summary: 'Seven letters, twelve notes.',
    color: 'cherry',
    checkpointLessonId: 'u1-l2-checkpoint',
    ...fields,
  };
  return Object.entries(all)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

const QUIZ = `quiz:
  - type: generated
    generator: nameNote
    params: { strings: [6], frets: [0, 5], naturalsOnly: true }
    count: 2`;

const CARD = `<Card title="Seven letters">
<NoteRing naturalsOnly />

Music uses seven letters, A to G. After G comes A again.
</Card>`;

function lesson(
  o: {
    id?: string;
    unit?: string;
    order?: number;
    quiz?: string;
    body?: string;
    extra?: string;
  } = {},
) {
  return `---
id: ${o.id ?? 'u1-l1-seven-letters'}
unit: ${o.unit ?? 'u1'}
order: ${o.order ?? 1}
title: A lesson
goals: [Learn it]
xp: 10
srsTags: [note]
${o.quiz ?? QUIZ}${o.extra ? `\n${o.extra}` : ''}
---

${o.body ?? CARD}
`;
}

/** A clean unit: a lesson and its checkpoint. */
function unitFiles(overrides: Partial<Record<string, string>> = {}): ContentFile[] {
  const files: Record<string, string> = {
    [`${DIR}/unit.yaml`]: unitYaml(),
    [`${DIR}/01-seven-letters.mdx`]: lesson(),
    [`${DIR}/02-checkpoint.mdx`]: lesson({ id: 'u1-l2-checkpoint', order: 2 }),
  };
  for (const [path, text] of Object.entries(overrides)) {
    if (text === undefined) delete files[path];
    else files[path] = text;
  }
  return Object.entries(files).map(([path, text]) => ({ path, text }));
}

const rules = (problems: ContentProblem[]) => [...new Set(problems.map((p) => p.rule))];

async function expectOnly(files: ContentFile[], rule: ContentProblem['rule'], match: RegExp) {
  const problems = await checkContent(files);
  expect(rules(problems)).toEqual([rule]);
  expect(problems.map((p) => `${p.file}: ${p.message}`).join('\n')).toMatch(match);
  return problems;
}

it('passes a clean unit and a fixture lesson', async () => {
  const files = [
    ...unitFiles(),
    { path: 'content/fixtures/low-e.mdx', text: lesson({ id: 'fixture-a', unit: 'fixture' }) },
  ];
  expect(await checkContent(files)).toEqual([]);
});

it('passes no content at all', async () => {
  expect(await checkContent([])).toEqual([]);
});

describe('schema', () => {
  it('lesson frontmatter', async () => {
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ extra: 'level: 3' }) });
    const [problem] = await expectOnly(files, 'schema', /level/);
    expect(problem?.file).toBe(`${DIR}/01-seven-letters.mdx`);
  });

  it('a lesson with no frontmatter', async () => {
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: CARD });
    await expectOnly(files, 'schema', /frontmatter/);
  });

  it('unit.yaml', async () => {
    const files = unitFiles({ [`${DIR}/unit.yaml`]: unitYaml({ color: 'rgb(179, 32, 47)' }) });
    const [problem] = await expectOnly(files, 'schema', /color/);
    expect(problem?.file).toBe(`${DIR}/unit.yaml`);
  });

  it('a unit folder with no unit.yaml', async () => {
    await expectOnly(unitFiles({ [`${DIR}/unit.yaml`]: undefined }), 'schema', /unit\.yaml/);
  });

  it('a lesson filed under another unit', async () => {
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ unit: 'u2' }) });
    await expectOnly(files, 'schema', /u2.*u1|u1.*u2/);
  });

  it('MDX that does not compile', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({ body: '<Card title="Open">\n<NoteRing />' }),
    });
    await expectOnly(files, 'schema', /doesn't compile/);
  });

  it('a component lessons cannot use', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({
        body: '<Card title="Banjo">\n<NoteRing />\n<Banjo />\n\nPick.\n</Card>',
      }),
    });
    await expectOnly(files, 'schema', /Banjo/);
  });

  it('text outside a card', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({ body: `${CARD}\n\nA stray sentence.` }),
    });
    await expectOnly(files, 'schema', /outside a <Card>/);
  });

  it('a body with no cards', async () => {
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ body: '' }) });
    await expectOnly(files, 'schema', /no cards/);
  });

  it('a card with no title', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({ body: '<Card>\n<NoteRing />\n\nHi.\n</Card>' }),
    });
    await expectOnly(files, 'schema', /title/);
  });

  it('diagram props', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({
        body: '<Card title="Chords">\n<ChordBox root="H" quality="maj" />\n\nA chord.\n</Card>',
      }),
    });
    await expectOnly(files, 'schema', /ChordBox.*root/s);
  });

  it('a chord shape src/theory does not have', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({
        body: '<Card title="Sus">\n<ChordBox root="E" quality="sus2" rootString={6} />\n\nOpen.\n</Card>',
      }),
    });
    await expectOnly(files, 'schema', /ChordBox/);
  });
});

describe('generator', () => {
  it('params the generator refuses', async () => {
    const quiz = QUIZ.replace('strings: [6]', 'strings: [9]');
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ quiz }) });
    await expectOnly(files, 'generator', /nameNote.*strings/s);
  });

  it('params with no question in one of the tunings', async () => {
    // Fret 1 on string 6 is F in standard and F# in FACGCE, but D# in drop D: no natural note.
    const quiz = QUIZ.replace('frets: [0, 5]', 'frets: [1, 1]');
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ quiz }) });
    await expectOnly(files, 'generator', /Drop D/);
  });

  it('a lesson pinned to a tuning is only asked in it', async () => {
    const quiz = QUIZ.replace('frets: [0, 5]', 'frets: [1, 1]');
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({ quiz, extra: 'tuning: standard' }),
    });
    expect(await checkContent(files)).toEqual([]);
  });
});

describe('unique ids', () => {
  it('two lessons with one id', async () => {
    const files = unitFiles({
      [`${DIR}/02-checkpoint.mdx`]: lesson({ id: 'u1-l1-seven-letters', order: 2 }),
    });
    const problems = await checkContent(files);
    expect(rules(problems)).toContain('unique-id');
    expect(problems.find((p) => p.rule === 'unique-id')?.message).toMatch(/u1-l1-seven-letters/);
  });

  it('a lesson and a fixture with one id', async () => {
    const files = [
      ...unitFiles(),
      { path: 'content/fixtures/a.mdx', text: lesson({ unit: 'fixture' }) },
    ];
    await expectOnly(files, 'unique-id', /u1-l1-seven-letters/);
  });

  it('two units with one id', async () => {
    const other = 'content/units/02-low';
    const files = [
      ...unitFiles(),
      { path: `${other}/unit.yaml`, text: unitYaml({ order: 2, checkpointLessonId: 'u1b-l1' }) },
      { path: `${other}/01-a.mdx`, text: lesson({ id: 'u1b-l1' }) },
    ];
    await expectOnly(files, 'unique-id', /unit id u1/);
  });
});

describe('order', () => {
  it('a gap between units', async () => {
    const other = 'content/units/03-neck';
    const files = [
      ...unitFiles(),
      {
        path: `${other}/unit.yaml`,
        text: unitYaml({ id: 'u3', order: 3, checkpointLessonId: 'u3-l1' }),
      },
      { path: `${other}/01-a.mdx`, text: lesson({ id: 'u3-l1', unit: 'u3' }) },
    ];
    await expectOnly(files, 'order', /units.*1, 3/);
  });

  it('a gap between lessons', async () => {
    const files = unitFiles({
      [`${DIR}/02-checkpoint.mdx`]: lesson({ id: 'u1-l2-checkpoint', order: 3 }),
    });
    await expectOnly(files, 'order', /u1.*1, 3/);
  });

  it('two lessons with one order', async () => {
    const files = unitFiles({
      [`${DIR}/02-checkpoint.mdx`]: lesson({ id: 'u1-l2-checkpoint', order: 1 }),
    });
    const problems = await checkContent(files);
    expect(rules(problems)).toContain('order');
  });
});

describe('visual', () => {
  it('a card with only words', async () => {
    const files = unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({
        body: '<Card title="Words">\nJust words.\n</Card>',
      }),
    });
    await expectOnly(files, 'visual', /Words/);
  });

  it('a callout and a play button are not visuals', async () => {
    const body = `<Card title="Listen">
<Callout tone="tip">Listen first.</Callout>
<PlayButton notes={["E2"]} />
</Card>`;
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ body }) });
    await expectOnly(files, 'visual', /Listen/);
  });

  it('counts a visual nested inside other markup', async () => {
    const body = '<Card title="Nested">\n<div>\n<PianoStrip />\n</div>\n\nKeys.\n</Card>';
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ body }) });
    expect(await checkContent(files)).toEqual([]);
  });

  // Props that pass the schema can still draw nothing: a production build shows no error box.
  const drawn = (diagram: string, extra?: string) =>
    unitFiles({
      [`${DIR}/01-seven-letters.mdx`]: lesson({
        body: `<Card title="Shape">\n${diagram}\n\nA shape.\n</Card>`,
        extra,
      }),
    });

  it('a shape that runs past fret 24', async () => {
    // The root sits at fret 23; the 5th and octave would be at 25.
    const files = drawn('<PowerChord root="D#" string={6} minFret={12} />');
    await expectOnly(files, 'visual', /"Shape".*PowerChord.*fret 24/s);
  });

  it('scale and chord shapes that run past fret 24', async () => {
    // D# major from fret 12: the root is at 23 and the shapes climb to 25.
    const scale = drawn('<ScaleShape root="D#" scale="major" rootString={6} minFret={12} />');
    await expectOnly(scale, 'visual', /ScaleShape.*fret 24/s);
    const chord = drawn('<ChordBox root="D#" quality="maj" minFret={12} />');
    await expectOnly(chord, 'visual', /ChordBox.*fret 24/s);
  });

  it('a shape src/theory cannot place', async () => {
    const files = drawn('<IntervalShape root="C" interval="P8" string={1} minFret={13} />');
    await expectOnly(files, 'visual', /IntervalShape.*No room/s);
  });

  it('a fretboard left blank in one of the tunings', async () => {
    // E is open on string 6 in standard and at fret 2 in drop D, but at fret 11 in FACGCE.
    const files = drawn('<Fretboard notes={["E"]} strings={[6]} fretRange={[0, 5]} />');
    const problems = await expectOnly(files, 'visual', /Fretboard.*FACGCE/s);
    expect(problems).toHaveLength(1);
  });

  it('a lesson pinned to a tuning only draws its diagrams in it', async () => {
    const files = drawn(
      '<Fretboard notes={["E"]} strings={[6]} fretRange={[0, 5]} />',
      'tuning: standard',
    );
    expect(await checkContent(files)).toEqual([]);
  });

  it('a fretboard with a tuning toggle is drawn in each of its tunings', async () => {
    // Pinned to standard, but the toggle can show FACGCE, where E is at fret 11 on string 6.
    const toggled = drawn(
      '<Fretboard notes={["E"]} strings={[6]} fretRange={[0, 5]} tunings={["standard", "facgce"]} />',
      'tuning: standard',
    );
    const problems = await expectOnly(toggled, 'visual', /Fretboard.*FACGCE/s);
    expect(problems).toHaveLength(1);

    // Its own tunings are the only ones it draws in: FACGCE left out, nothing to report.
    const fine = drawn(
      '<Fretboard notes={["E"]} strings={[6]} fretRange={[0, 5]} tunings={["standard", "dropD"]} />',
    );
    expect(await checkContent(fine)).toEqual([]);
  });
});

describe('words', () => {
  const card = (words: number, extra = '') =>
    `<Card title="Many many words in this title">\n<NoteRing label="lots of words in a label do not count at all here" />\n${extra}\n${Array.from({ length: words }, (_, i) => `word${i}`).join(' ')}\n</Card>`;

  it('a card over 50 words', async () => {
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ body: card(51) }) });
    await expectOnly(files, 'words', /51 words/);
  });

  it('50 words is fine; the title and labels do not count', async () => {
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ body: card(50) }) });
    expect(await checkContent(files)).toEqual([]);
  });

  it('words in a callout and in bold count', async () => {
    const extra = '<Callout tone="tip">one two three</Callout>\n\n**four** five';
    const files = unitFiles({ [`${DIR}/01-seven-letters.mdx`]: lesson({ body: card(46, extra) }) });
    await expectOnly(files, 'words', /51 words/);
  });
});

describe('checkpoint', () => {
  it('a checkpoint id no lesson has', async () => {
    const files = unitFiles({ [`${DIR}/unit.yaml`]: unitYaml({ checkpointLessonId: 'u1-nope' }) });
    await expectOnly(files, 'checkpoint', /u1-nope/);
  });

  it('a checkpoint that is not the last lesson', async () => {
    const files = unitFiles({
      [`${DIR}/unit.yaml`]: unitYaml({ checkpointLessonId: 'u1-l1-seven-letters' }),
    });
    await expectOnly(files, 'checkpoint', /last/);
  });

  it('a checkpoint from another unit', async () => {
    const other = 'content/units/02-low';
    const files = [
      ...unitFiles(),
      {
        path: `${other}/unit.yaml`,
        text: unitYaml({ id: 'u2', order: 2, checkpointLessonId: 'u1-l2-checkpoint' }),
      },
      { path: `${other}/01-a.mdx`, text: lesson({ id: 'u2-l1', unit: 'u2' }) },
    ];
    await expectOnly(files, 'checkpoint', /u1-l2-checkpoint/);
  });
});
