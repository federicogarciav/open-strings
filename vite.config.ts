import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { contentChunk, contentPlugins } from './scripts/vite-content';
import { drillsCheckPlugin } from './scripts/vite-drills';
import { headTags, siteUrl } from './src/app/headTags';
import { parseTokens } from './src/ui/tokens';

// GitHub Pages serves the app from https://<user>.github.io/open-strings/
const BASE = '/open-strings/';
// The browser bar and the splash screen take the page background from the tokens.
const { bg } = parseTokens(readFileSync('src/ui/tokens.css', 'utf8'));
// F16.6: absolute links for the share card and the canonical URL.
const SITE = siteUrl(process.env, BASE);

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
  base: BASE,
  plugins: [
    ...contentPlugins(),
    drillsCheckPlugin(),
    react({ include: /\.(mdx|js|jsx|ts|tsx)$/ }),
    tailwindcss(),
    {
      name: 'theme-color',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'theme-color', content: bg! }, injectTo: 'head' },
        ...headTags(SITE),
      ],
    },
    // docs/PLAN.md F15.1: installable, and everything cached for offline use. main.tsx registers
    // the worker; a new version waits until the player taps Reload.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // The icons are already in globPatterns.
      includeManifestIcons: false,
      manifest: {
        id: BASE,
        name: 'Open Strings',
        short_name: 'Open Strings',
        description: 'Learn guitar theory and the fretboard.',
        display: 'standalone',
        orientation: 'any',
        start_url: BASE,
        scope: BASE,
        theme_color: bg,
        background_color: bg,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app, the lesson chunks, the fonts, the licenses and every sound.
        globPatterns: ['**/*.{js,css,html,woff2,png,mp3,txt}'],
        // The overdrive soundfont is 2.8 MB, over Workbox's 2 MB default.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Serve the first visit too, without waiting for a second load.
        clientsClaim: true,
      },
    }),
  ],
  build: {
    // The bundled libraries' licenses, linked from Profile > About.
    license: { fileName: 'licenses.txt' },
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
