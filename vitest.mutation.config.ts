import { defineConfig } from 'vitest/config';
import { contentPlugins } from './scripts/vite-content';

// Used by Stryker only: it can't run Browser Mode, so this is the Node unit tests alone. The content
// plugins load unit.yaml and lesson files the way vite.config.ts does, for the tests that read the
// real content.
export default defineConfig({
  plugins: contentPlugins(),
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['src/**/*.browser.test.{ts,tsx}'],
  },
});
