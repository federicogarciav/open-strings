import { expect, test, type Page } from '@playwright/test';

// F16.1: narrow phones never scroll sideways, and wide screens keep a readable column.
const TABS = ['learn', 'practice', 'profile', 'jam'] as const;

// Runs in the page; e2e is typed for Node, so the DOM globals come from globalThis.
const overflow = (page: Page) =>
  page.evaluate(() => {
    const { document: doc, innerWidth } = globalThis as unknown as {
      document: { documentElement: { scrollWidth: number } };
      innerWidth: number;
    };
    return doc.documentElement.scrollWidth - innerWidth;
  });

for (const width of [320, 360]) {
  test(`no tab scrolls sideways at ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    for (const tab of TABS) {
      await page.goto(`./#/${tab}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await overflow(page), `${tab} overflows`).toBe(0);
    }
  });
}

test('tab screens keep a 576 px column on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const tab of ['learn', 'practice', 'profile'] as const) {
    await page.goto(`./#/${tab}`);
    // The h1 is a block, so its width is the page column's.
    const box = await page.getByRole('heading', { level: 1 }).boundingBox();
    expect(box!.width, `${tab} column`).toBeLessThanOrEqual(576);
  }
});

// F16.2: after Check, the verdict and Continue are both on screen, in portrait and landscape.
test('the verdict and Continue are on screen after Check', async ({ page }) => {
  await page.goto('./#/lesson/u2-l1-low-e?seed=3');
  for (;;) {
    const next = page.getByRole('button', { name: /^(Next|Start quiz)$/ });
    const label = await next.innerText();
    await next.click();
    if (label === 'Start quiz') break;
  }
  // The radio is drawn under its label; the label takes the tap.
  await page.getByRole('radio').first().click({ force: true });
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('feedback')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Continue' })).toBeInViewport({ ratio: 1 });
});

// F16.5: wide screens get a left rail and an Up next column on Learn.
test('at 1280x800 the rail replaces the bottom bar and Start works from Up next', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#/learn');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toHaveCount(1);
  const box = (await nav.boundingBox())!;
  // A rail down the left, not a bar along the bottom.
  expect(box.x).toBe(0);
  expect(box.height).toBeGreaterThan(600);
  const next = page.getByRole('complementary', { name: 'Up next' });
  await next.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(/#\/lesson\//);
});
