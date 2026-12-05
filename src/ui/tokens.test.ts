import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, findHexColors, parseTokens } from './tokens';

const TOKENS_FILE = 'src/ui/tokens.css';
const tokens = parseTokens(readFileSync(TOKENS_FILE, 'utf8'));

// docs/PLAN.md section 7. Names only: the values live in tokens.css alone.
const TOKEN_NAMES = [
  'bg',
  'surface',
  'surface-2',
  'border',
  'text',
  'text-muted',
  'on-primary',
  'gold',
  'gold-text',
  'success',
  'success-bg',
  'error',
  'streak',
  'wood',
  'fret',
  'string',
  'inlay',
  'degree-root',
  'degree-third',
  'degree-fifth',
  'degree-seventh',
  'degree-other',
  'degree-blue',
];

describe('tokens.css', () => {
  it.each(TOKEN_NAMES)('defines --%s as a hex color', (name) => {
    expect(tokens[name]).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('matches the values in docs/PLAN.md section 7', () => {
    // The plan's tables are the source of truth: every `--token` | `#hex` row must match.
    const plan = readFileSync('docs/PLAN.md', 'utf8');
    const section = plan.slice(plan.indexOf('## 7.'), plan.indexOf('## 8.'));
    const rows = [...section.matchAll(/\| `--([\w-]+)` \| `(#[0-9A-Fa-f]{6})` \|/g)];
    expect(rows.length).toBe(17);
    for (const [, name, hex] of rows) expect(tokens[name!]?.toLowerCase()).toBe(hex!.toLowerCase());

    const degreeRows = [...section.matchAll(/\| ([^|]+) \| [^|]+ \| `(#[0-9A-Fa-f]{6})` \|/g)];
    const byDegree = Object.fromEntries(degreeRows.map(([, d, hex]) => [d!.trim(), hex!]));
    expect(byDegree).toEqual({
      'Root (1)': expect.any(String),
      '3rd / b3': expect.any(String),
      '5th': expect.any(String),
      '7th / b7': expect.any(String),
      '2, 4, 6 and others': expect.any(String),
      'b5 (blue note)': expect.any(String),
    });
    const lower = (hex: string | undefined) => hex?.toLowerCase();
    expect(lower(tokens['degree-root'])).toBe(lower(byDegree['Root (1)']));
    expect(lower(tokens['degree-third'])).toBe(lower(byDegree['3rd / b3']));
    expect(lower(tokens['degree-fifth'])).toBe(lower(byDegree['5th']));
    expect(lower(tokens['degree-seventh'])).toBe(lower(byDegree['7th / b7']));
    expect(lower(tokens['degree-other'])).toBe(lower(byDegree['2, 4, 6 and others']));
    expect(lower(tokens['degree-blue'])).toBe(lower(byDegree['b5 (blue note)']));
  });
});

// Hex fixtures are assembled at runtime so this file passes its own scan.
const hx = (digits: string) => `#${digits}`;

describe('findHexColors', () => {
  it.each([
    [`color: ${hx('fff')};`, [hx('fff')]],
    [`const c = '${hx('0E0F13')}';`, [hx('0E0F13')]],
    [`fill="${hx('7c5cffcc')}"`, [hx('7c5cffcc')]],
    [`a ${hx('abcd')} b`, [hx('abcd')]],
  ])('finds the hex color in %s', (text, found) => {
    expect(findHexColors(text)).toEqual(found);
  });

  it.each([
    "label: '#4'",
    'degree #5 and b5',
    'see issue #12345',
    'href="#/dev/ui"',
    'a #abcde b',
    '#1234567',
  ])('ignores %s', (text) => {
    expect(findHexColors(text)).toEqual([]);
  });
});

describe('no raw hex outside tokens.css', () => {
  // Every file git knows about or would add, so a new file can't slip past before its first commit.
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .filter((file) => /\.(tsx?|jsx?|mjs|cjs|css|html|mdx|svg|ya?ml)$/.test(file))
    // The plan documents the token values; it isn't code.
    .filter((file) => file !== TOKENS_FILE && !file.startsWith('docs/'));

  it('scans the source tree', () => {
    expect(files).toContain('src/main.tsx');
    expect(files).toContain('src/index.css');
    expect(files).toContain('index.html');
  });

  it('finds no hex color literal in any other file', () => {
    const offenders = files.flatMap((file) =>
      findHexColors(readFileSync(file, 'utf8')).map((hex) => `${file}: ${hex}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a color on itself', () => {
    expect(contrastRatio(hx('000000'), hx('ffffff'))).toBeCloseTo(21, 5);
    expect(contrastRatio(hx('ffffff'), hx('000000'))).toBeCloseTo(21, 5);
    expect(contrastRatio(hx('7c5cff'), hx('7c5cff'))).toBe(1);
  });

  it('matches known WCAG values', () => {
    expect(contrastRatio(hx('767676'), hx('ffffff'))).toBeCloseTo(4.54, 2);
    expect(contrastRatio(hx('777777'), hx('ffffff'))).toBeCloseTo(4.48, 2);
    // Low channel values use the linear part of the sRGB curve.
    expect(contrastRatio(hx('0a0a0a'), hx('000000'))).toBeCloseTo(1.06, 2);
  });

  it('accepts 3-digit hex', () => {
    expect(contrastRatio(hx('fff'), hx('000'))).toBeCloseTo(21, 5);
  });

  it('rejects anything that is not a hex color', () => {
    expect(() => contrastRatio('var(--bg)', hx('000000'))).toThrow(/hex/);
  });
});

// WCAG 2.x AA: 4.5:1 for text, 3:1 for icons, rings and other non-text marks.
const AA = 4.5;
const NON_TEXT = 3;
const BACKGROUNDS = ['bg', 'surface', 'surface-2'];
type Pair = [foreground: string, background: string, min: number];

describe('WCAG AA contrast of the pairs the UI uses', () => {
  const pairs: Pair[] = [
    ...BACKGROUNDS.flatMap((bg): Pair[] => [
      ['text', bg, AA],
      ['text-muted', bg, AA],
      // Eyebrows and labels in gold.
      ['gold-text', bg, AA],
      ['error', bg, AA],
      // Gold progress fills and icons, the streak flame.
      ['gold', bg, NON_TEXT],
      ['streak', bg, NON_TEXT],
    ]),
    ['success', 'bg', AA],
    ['success', 'surface', AA],
    // The correct-answer panel: its title in green, its body in ink.
    ['success', 'success-bg', AA],
    ['text', 'success-bg', AA],
    // Primary buttons: ivory on ink; Continue: ivory on green.
    ['on-primary', 'text', AA],
    ['on-primary', 'success', AA],
    // Labels printed on degree markers, as the section 7 table pairs them.
    ['on-primary', 'degree-root', AA],
    ['text', 'degree-third', AA],
    ['on-primary', 'degree-fifth', AA],
    ['on-primary', 'degree-seventh', AA],
    ['text', 'degree-other', AA],
    ['text', 'degree-blue', AA],
    // The ivory ring around every marker, and inlays, on the rosewood board.
    ['on-primary', 'wood', NON_TEXT],
    ['inlay', 'wood', NON_TEXT],
    ['string', 'wood', NON_TEXT],
  ];

  it.each(pairs)('--%s on --%s reaches %s:1', (fg, bg, min) => {
    expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
  });
});
