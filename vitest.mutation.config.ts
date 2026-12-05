import { defineConfig } from 'vitest/config';

// Used by Stryker only: it can't run Browser Mode, so this is the Node unit tests alone.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['src/**/*.browser.test.{ts,tsx}'],
  },
});
