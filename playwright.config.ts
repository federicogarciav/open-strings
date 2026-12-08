import { defineConfig, devices } from '@playwright/test';

// Not Vite's default preview port, so a manual `npm run preview` can stay running.
const port = 4273;
const baseURL = `http://localhost:${port}/open-strings/`;
const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };

// Only the offline project may use a service worker, and it runs only the specs that need one.
const offlineSpecs = ['**/offline.spec.ts', '**/pwa.spec.ts'];
// Screenshot baselines are made on Linux in CI (fonts differ per OS), so visual runs in CI only.
const visualSpecs = '**/visual/**/*.spec.ts';
const online = { testIgnore: [...offlineSpecs, visualSpecs] };
const visual = process.env.CI
  ? [
      {
        name: 'visual',
        testMatch: visualSpecs,
        use: { ...devices['Pixel 7'], viewport: portrait },
      },
    ]
  : [];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, serviceWorkers: 'block', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'iphone-portrait',
      ...online,
      use: { ...devices['iPhone 14'], viewport: portrait },
    },
    {
      name: 'iphone-landscape',
      ...online,
      use: { ...devices['iPhone 14 landscape'], viewport: landscape },
    },
    { name: 'pixel-portrait', ...online, use: { ...devices['Pixel 7'] } },
    {
      name: 'offline',
      testMatch: offlineSpecs,
      use: { ...devices['Pixel 7'], serviceWorkers: 'allow' },
    },
    ...visual,
  ],
  webServer: {
    command: `npx vite build && npx vite preview --port ${port} --strictPort`,
    url: baseURL,
    // Never test a stale build left running from an earlier session.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
