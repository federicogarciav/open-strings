import { expect, test } from '@playwright/test';

test('home (the Learn tab) loads', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('./');

  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
  // F16.6: each screen names itself in the title.
  await expect(page).toHaveTitle('Learn · Open Strings');
  expect(errors).toEqual([]);
});

test('home is on the aged-cream background', async ({ page }) => {
  await page.goto('./');

  // --bg and --text from docs/PLAN.md section 7.
  const body = page.locator('body');
  await expect(body).toHaveCSS('background-color', 'rgb(242, 236, 223)');
  await expect(body).toHaveCSS('color', 'rgb(27, 24, 21)');
});

// GitHub Pages serves the app under /open-strings/. `vite preview` falls back to index.html for
// unknown paths, so a wrong `base` would still load here: check the built URLs themselves.
test('built assets are served from /open-strings/', async ({ page }) => {
  await page.goto('./');

  await expect(page.locator('script[type="module"]')).toHaveAttribute(
    'src',
    /^\/open-strings\/assets\//,
  );
  await expect(page.locator('link[rel="stylesheet"]')).toHaveAttribute(
    'href',
    /^\/open-strings\/assets\//,
  );
});
