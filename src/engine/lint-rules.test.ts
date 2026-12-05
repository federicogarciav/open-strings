import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Lints a snippet as if it lived at `filePath`, with the real project config.
const lint = async (code: string, filePath: string) => {
  const [result] = await new ESLint().lintText(code, { filePath });
  return result?.messages ?? [];
};
const rulesReported = async (code: string, filePath: string) =>
  (await lint(code, filePath)).map((m) => m.ruleId);

const timeout = 30_000;

describe('Math.random ban', { timeout }, () => {
  it.each([
    'src/engine/generators/fixture.ts',
    'src/app/fixture.tsx',
    'src/theory/fixture.ts',
    'scripts/fixture.ts',
    'e2e/fixture.spec.ts',
    'src/features/rng.ts',
    'src/engine/generators/rng.ts',
  ])('reports Math.random in %s', async (filePath) => {
    expect(await rulesReported('export const x = Math.random();\n', filePath)).toContain(
      'no-restricted-properties',
    );
  });

  it('reports destructuring random from Math', async () => {
    expect(
      await rulesReported('const { random } = Math;\nexport const x = random();\n', 'src/app/f.ts'),
    ).toContain('no-restricted-properties');
  });

  it.each([
    ['globalThis', 'src/app/f.ts'],
    ['window', 'src/app/f.ts'],
    ['self', 'src/app/f.ts'],
    ['globalThis', 'src/theory/f.ts'],
  ])('reports %s.Math.random in %s', async (global, filePath) => {
    expect(await rulesReported(`export const x = ${global}.Math.random();\n`, filePath)).toContain(
      'no-restricted-syntax',
    );
  });

  it('allows it in src/engine/rng.ts', async () => {
    expect(await lint('export const x = Math.random();\n', 'src/engine/rng.ts')).toEqual([]);
  });
});

describe('src/theory import boundary', { timeout }, () => {
  const importing = (from: string) => `export * from '${from}';\n`;

  it.each([
    ['../app', 'src/theory/a.ts'],
    ['./../app', 'src/theory/a.ts'],
    ['./sub/../../app', 'src/theory/a.ts'],
    ['../../engine', 'src/theory/x/a.ts'],
    ['../../../../../app', 'src/theory/a/b/c/d/a.ts'],
    ['src/app', 'src/theory/a.ts'],
    ['react', 'src/theory/a.ts'],
    ['react-dom/client', 'src/theory/a/b/c/d/a.ts'],
  ])('reports an import of %s from %s', async (from, filePath) => {
    expect(await rulesReported(importing(from), filePath)).toContain('no-restricted-imports');
  });

  it('reports a dynamic import', async () => {
    expect(
      await rulesReported("export const x = () => import('../storage');\n", 'src/theory/a.ts'),
    ).toContain('no-restricted-syntax');
  });

  it.each([
    ['./note', 'src/theory/a.ts'],
    ['../note', 'src/theory/x/a.ts'],
    ['../../../../note', 'src/theory/a/b/c/d/a.ts'],
    ['./sub/ab', 'src/theory/a.ts'],
    ['tonal', 'src/theory/a.ts'],
  ])('allows an import of %s from %s', async (from, filePath) => {
    expect(await lint(importing(from), filePath)).toEqual([]);
  });
});
