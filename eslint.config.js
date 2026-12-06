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
const randomMessage = 'Use createRng from src/engine/rng.ts.';
const randomViaGlobal = {
  selector:
    "MemberExpression[property.name='random'][object.type='MemberExpression'][object.property.name='Math']",
  message: randomMessage,
};
const noMathRandom = {
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: randomMessage },
  ],
};

// Storage goes through the repositories in src/storage; only the adapter touches localStorage
// (docs/PLAN.md section 4). Bare `localStorage` is a global; the selectors catch window.localStorage,
// globalThis['localStorage'] and destructuring it out of window.
const storageMessage =
  'Use the repositories in src/storage: only src/storage/adapter.ts touches localStorage.';
const noLocalStorageGlobal = {
  'no-restricted-globals': ['error', { name: 'localStorage', message: storageMessage }],
};
const localStorageSyntax = [
  "MemberExpression[property.name='localStorage']",
  "MemberExpression[property.value='localStorage']",
  "ObjectPattern > Property[key.name='localStorage']",
].map((selector) => ({ selector, message: storageMessage }));
const restrictSyntax = (...selectors) => ({ 'no-restricted-syntax': ['error', ...selectors] });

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
    // Randomness only through the seeded RNG, so tests and quizzes stay reproducible. Storage only
    // through the repositories.
    rules: {
      ...noMathRandom,
      ...noLocalStorageGlobal,
      ...restrictSyntax(randomViaGlobal, ...localStorageSyntax),
    },
  },
  // Each exception below replaces the rule options above for its files, so it repeats the rest.
  {
    files: ['src/engine/rng.ts'],
    rules: { 'no-restricted-properties': 'off', ...restrictSyntax(...localStorageSyntax) },
  },
  {
    // Section 10: tests clear and seed the real storage.
    files: ['src/storage/adapter.ts', '**/*.test.{ts,tsx}', 'e2e/**/*.ts'],
    rules: { 'no-restricted-globals': 'off', ...restrictSyntax(randomViaGlobal) },
  },
  {
    // no-restricted-imports ignores import().
    files: ['src/theory/**/*.{ts,tsx}'],
    rules: restrictSyntax(randomViaGlobal, ...localStorageSyntax, {
      selector: 'ImportExpression',
      message,
    }),
  },
);
