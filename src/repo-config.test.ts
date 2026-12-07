import { execFileSync } from 'node:child_process';
import { matchesGlob, posix } from 'node:path';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import config from '../vite.config';
import mutationConfig from '../vitest.mutation.config';

type Globs = { name?: string; include?: string[]; exclude?: string[] };

const runs = ({ include = [], exclude = [] }: Globs, file: string) =>
  include.some((glob) => matchesGlob(file, glob)) &&
  !exclude.some((glob) => matchesGlob(file, glob));

// The configs are plain objects here; Vitest's config types are unions this test doesn't need.
const projects = (config.test?.projects as { test: Globs }[]).map((project) => project.test);

describe('test file globs', () => {
  it.each([
    ['src/a.test.ts', 'unit'],
    ['src/engine/a.prop.test.ts', 'unit'],
    ['src/ui/a.test.tsx', 'unit'],
    ['src/ui/a.browser.test.tsx', 'component'],
    ['src/ui/a.browser.test.ts', 'component'],
    ['src/fretboard/a.perf.browser.test.tsx', 'perf'],
  ])('runs %s in the %s project only', (file, project) => {
    expect(projects.filter((p) => runs(p, file)).map((p) => p.name)).toEqual([project]);
  });

  it('runs perf tests in a real browser, like the component tests', () => {
    const all = config.test?.projects as { test: { name?: string; browser?: unknown } }[];
    const browserOf = (name: string) => all.find((p) => p.test.name === name)?.test.browser;
    expect(browserOf('perf')).toEqual(browserOf('component'));
  });

  it.each([
    ['src/engine/a.test.ts', true],
    ['src/engine/a.test.tsx', true],
    ['src/engine/a.browser.test.ts', false],
    ['src/engine/a.browser.test.tsx', false],
  ])('mutation testing runs %s: %s', (file, expected) => {
    expect(runs(mutationConfig.test as Globs, file)).toBe(expected);
  });
});

describe('.gitignore', () => {
  // Asks git about the path only; no env file is read or needs to exist.
  const ignored = (path: string) => {
    try {
      execFileSync('git', ['check-ignore', '--quiet', '--no-index', path]);
      return true;
    } catch (error) {
      if ((error as { status?: number }).status === 1) return false;
      throw error;
    }
  };

  it.each(['.env', '.env.local', '.env.production'])('ignores %s', (path) => {
    expect(ignored(path)).toBe(true);
  });

  it('keeps the .env.example template committable', () => {
    expect(ignored('.env.example')).toBe(false);
  });
});

describe('Playwright visual project', () => {
  // The config reads process.env.CI at import time, so each case loads a fresh copy.
  const load = async (ci: string | undefined) => {
    const { vi } = await import('vitest');
    vi.resetModules();
    vi.stubEnv('CI', ci);
    try {
      const { default: pw } = await import('../playwright.config');
      return pw.projects ?? [];
    } finally {
      vi.unstubAllEnvs();
    }
  };

  it('runs screenshot specs only in CI, where the Linux baselines live', async () => {
    expect((await load(undefined)).map((p) => p.name)).not.toContain('visual');
    const ci = await load('true');
    const visual = ci.find((p) => p.name === 'visual');
    expect(visual?.testMatch).toBe('**/visual/**/*.spec.ts');
  });

  it('keeps screenshot specs out of every other project', async () => {
    for (const project of await load('true')) {
      if (project.name === 'visual' || project.name === 'offline') continue;
      expect(project.testIgnore).toContain('**/visual/**/*.spec.ts');
    }
  });
});

describe('npm scripts', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts: Record<string, string>;
  };

  // Coverage instrumentation slows every script about 4x, so frame-budget tests run on their own.
  it('measures coverage over the unit and component projects, not perf', () => {
    expect(scripts['test:coverage']).toMatch(/--project unit --project component/);
    expect(scripts['test:coverage']).not.toMatch(/perf/);
  });

  it('still runs the perf project in check', () => {
    expect(scripts['test:perf']).toMatch(/run --project perf$/);
    expect(scripts.check).toContain('npm run test:perf');
  });
});

describe('Stryker mutation config', () => {
  const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

  /** Every repo file a module pulls in through relative imports, itself included. */
  function importGraph(entry: string): string[] {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const code = readFileSync(file, 'utf8');
      for (const [, spec] of code.matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
        const base = posix.join(posix.dirname(file), spec!);
        const target = ['', '.ts', '.tsx', '/index.ts'].map((ext) => base + ext).find(isFile);
        if (target && !target.endsWith('.yaml') && !target.endsWith('.json')) visit(target);
      }
    };
    visit(entry);
    return [...seen];
  }

  // Vitest reruns every test when a file the config imports changes, and Stryker asks Vitest for the
  // tests related to the code it mutates. With src/theory or src/engine in a config's imports, a
  // mutation run would run every unit test, including the git hook and .gitignore tests that can't
  // pass in Stryker's sandbox copy. This file imports vite.config.ts, so that one counts too.
  it.each([
    ['vitest.mutation.config.ts', 'scripts/vite-content.ts'],
    ['vite.config.ts', 'scripts/vite-drills.ts'],
  ])('%s imports no theory or engine code', (config, plugin) => {
    const graph = importGraph(config);
    expect(graph).toContain(plugin);
    expect(graph.filter((f) => /^src\/(theory|engine)\//.test(f))).toEqual([]);
  });
});
