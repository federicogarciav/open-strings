import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { contentChunk, contentPlugins } from './scripts/vite-content';
import { drillsCheckPlugin } from './scripts/vite-drills';

const PERF_TESTS = 'src/**/*.perf.browser.test.{ts,tsx}';

// Real Chromium for component and perf tests, sized like the phone in portrait. A fresh object
// per project: Vitest fills in each project's browser instances in place.
const provider = playwright();
const browser = () => ({
  enabled: true,
  headless: true,
  provider,
  instances: [{ browser: 'chromium' as const }],
  viewport: { width: 390, height: 844 },
  screenshotFailures: false,
});

export default defineConfig({
  // GitHub Pages serves the app from https://<user>.github.io/open-strings/
  base: '/open-strings/',
  plugins: [
    ...contentPlugins(),
    drillsCheckPlugin(),
    react({ include: /\.(mdx|js|jsx|ts|tsx)$/ }),
    tailwindcss(),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Lesson content stays out of the first load: one chunk per unit, fetched when a lesson
        // opens (docs/PLAN.md F8.1).
        codeSplitting: {
          groups: [
            {
              debugName: 'lesson content',
              // Only the lesson modules: their imports (React's JSX runtime) stay where they were.
              includeDependenciesRecursively: false,
              name: (id: string) => contentChunk(id),
              test: (id: string) => contentChunk(id) !== null,
            },
          ],
        },
      },
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/**/*.browser.test.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'component',
          include: ['src/**/*.browser.test.{ts,tsx}'],
          exclude: [PERF_TESTS],
          browser: browser(),
        },
      },
      {
        // Frame-budget tests. They run without coverage: V8's instrumentation slows every script,
        // React included, about 4x, which would measure the instrumentation, not the code.
        extends: true,
        test: { name: 'perf', include: [PERF_TESTS], browser: browser() },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // main.tsx only mounts <App /> on the page; the e2e suite is what runs it.
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx'],
      reporter: ['text', 'html'],
      // docs/PLAN.md section 10. Thresholds only ever go up.
      thresholds: {
        lines: 85,
        branches: 80,
        'src/theory/**': { lines: 95, branches: 90 },
        'src/engine/**': { lines: 95, branches: 90 },
      },
    },
  },
});
