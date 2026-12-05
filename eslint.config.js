import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// src/theory is pure and framework-free (docs/PLAN.md section 3): it may import its own files and
// third-party math such as tonal, nothing from the app. A relative path that climbs more levels than
// the file is deep inside src/theory has left the module, so there is one block per depth.
const message =
  'src/theory is pure: it cannot import from the rest of the app or from UI libraries.';
const theoryBoundary = Array.from({ length: 8 }, (_, depth) => ({
  files: [`src/theory/${'*/'.repeat(depth)}*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          { regex: `^(\\./)?(\\.\\./){${depth}}\\.\\.(/|$)`, message },
          // Down into a folder and back up, e.g. ./sub/../../app
          { regex: String.raw`(^|/)(?!\.\.?/)[^/]+/(.*/)?\.\.(/|$)`, message },
          { regex: '^(/|src/|@/|~/)', message },
          { regex: '^(react|react-dom|react-router|zustand)(/|$)', message },
        ],
      },
    ],
  },
}));

// no-restricted-properties only sees `Math.random`, not `globalThis.Math.random`.
const randomViaGlobal = {
  selector:
    "MemberExpression[property.name='random'][object.type='MemberExpression'][object.property.name='Math']",
  message: 'Use createRng from src/engine/rng.ts.',
};

export default defineConfig(
  globalIgnores([
    'dist',
    'coverage',
    'reports',
    'playwright-report',
    'test-results',
    '.stryker-tmp',
    '.lighthouseci',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.{js,mjs,ts}', 'scripts/**/*.{js,mjs,ts}', 'e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  theoryBoundary,
  {
    // Randomness only through the seeded RNG, so tests and quizzes stay reproducible.
    ignores: ['src/engine/rng.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use createRng from src/engine/rng.ts.' },
      ],
      'no-restricted-syntax': ['error', randomViaGlobal],
    },
  },
  {
    // no-restricted-imports ignores import(). This replaces the options above, so repeat them.
    files: ['src/theory/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', randomViaGlobal, { selector: 'ImportExpression', message }],
    },
  },
);
