import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// docs/PLAN.md section 7 (F16): motion uses the --dur-* and --ease-* tokens and animates only
// transform and opacity. A scan of the source, so a raw value can't slip back in.
const SRC = join(import.meta.dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    const code = /\.(tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name);
    return code && entry.name !== 'tokens.css' ? [path] : [];
  });
}

// Each rule with lines it must catch, so a broken pattern can't pass by matching nothing.
const RULES: [string, RegExp, string[]][] = [
  [
    'a raw duration (use a --dur-* token)',
    /\b\d+m?s\b(?![\w-])|duration-\d/,
    ['animation: pop 200ms;', 'className="duration-150"'],
  ],
  [
    'a stock easing (use a --ease-* token)',
    /(^|[^-\w])ease-(out|in-out|in|linear)\b/,
    ['className="ease-out"'],
  ],
  [
    'a transition on something other than transform or opacity',
    // The bare `transition` class animates colors and shadows too.
    /transition-(colors|all|shadow)\b|transition-\[(?!(transform|opacity)\])|transition:(?!\s*none)|transition-property:(?!\s*(transform|opacity|none)\s*;)|(^|[\s"'`])transition(?=[\s"'`]|$)/,
    [
      'className="transition-colors"',
      'className="transition hover:bg-gold"',
      'transition: color 1s;',
      'transition-property: width;',
      'className="transition-[stroke-dashoffset]"',
    ],
  ],
];

describe('motion follows the tokens (section 7)', () => {
  const files = sources(SRC);

  it('finds the source to scan', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it.each(RULES)('catches %s', (_, rule, bad) => {
    expect(bad.filter((line) => !rule.test(line))).toEqual([]);
  });

  it.each(RULES)('no file has %s', (_, rule) => {
    const hits = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (rule.test(line) ? [`${relative(SRC, file)}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
