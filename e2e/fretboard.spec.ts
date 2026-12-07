import { expect, test, type Page } from '@playwright/test';

const isLandscape = (page: Page) => page.viewportSize()!.width > page.viewportSize()!.height;

async function open(page: Page, query: string) {
  await page.goto(`./#/dev/fretboard?${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Fretboard playground' })).toBeVisible();
}

/** True when the fret's whole column is inside the board's scroll area. */
async function columnInView(page: Page, fret: number) {
  // Right after a rotation the board can be mid re-layout with no box yet: report "not in view"
  // so expect.poll tries again, where a throw would end the poll at once.
  const view = await page.getByTestId('fretboard-scroll').boundingBox();
  const col = await page.locator(`[data-fret-column="${fret}"]`).boundingBox();
  if (!view || !col) return false;
  return col.x >= view.x - 0.5 && col.x + col.width <= view.x + view.width + 0.5;
}

/**
 * The frets 0..last whose whole column is inside the scroll area, measured with the same rule as
 * columnInView but in one browser call: 26 round trips per poll ran past the timeout on a busy
 * machine.
 */
async function columnsInView(page: Page, last: number) {
  // Runs in the page; e2e is typed for Node, so the DOM shapes it reads are declared here.
  type Rect = { x: number; width: number };
  type El = { getBoundingClientRect(): Rect };
  type Doc = { querySelector(selector: string): El | null };
  return page.evaluate((lastFret) => {
    const doc = (globalThis as unknown as { document: Doc }).document;
    const view = doc.querySelector('[data-testid="fretboard-scroll"]')!.getBoundingClientRect();
    const shown: number[] = [];
    for (let fret = 0; fret <= lastFret; fret++) {
      const col = doc.querySelector(`[data-fret-column="${fret}"]`)!.getBoundingClientRect();
      if (col.x >= view.x - 0.5 && col.x + col.width <= view.x + view.width + 0.5) shown.push(fret);
    }
    return shown;
  }, last);
}

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => {
    const { document: doc, innerWidth } = globalThis as unknown as {
      document: { documentElement: { scrollWidth: number } };
      innerWidth: number;
    };
    return doc.documentElement.scrollWidth <= innerWidth;
  });

test('tapping a cell reports its string and fret', async ({ page }) => {
  await open(page, 'range=0-5');
  const readout = page.getByTestId('tap-readout');
  for (const [string, fret] of [
    [1, 0],
    [3, 2],
    [6, 5],
    [2, 4],
    [5, 1],
  ] as const) {
    await page.getByRole('button', { name: `String ${string}, fret ${fret}` }).tap();
    await expect(readout).toHaveText(`Tapped string ${string}, fret ${fret}`);
  }
});

test('every cell is at least 44 by 44 px', async ({ page }) => {
  await open(page, 'range=0-5');
  const cells = page.locator('[data-cell]');
  await expect(cells).toHaveCount(36);
  for (const cell of await cells.all()) {
    const b = (await cell.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
});

test('a tap just either side of the line between two strings lands on the nearer one', async ({
  page,
}) => {
  await open(page, 'range=0-5');
  const readout = page.getByTestId('tap-readout');
  const upper = (await page.getByRole('button', { name: 'String 3, fret 2' }).boundingBox())!;
  const lower = (await page.getByRole('button', { name: 'String 4, fret 2' }).boundingBox())!;
  const x = upper.x + upper.width / 2;
  const line = (upper.y + upper.height + lower.y) / 2;
  await page.touchscreen.tap(x, line - 4);
  await expect(readout).toHaveText('Tapped string 3, fret 2');
  await page.touchscreen.tap(x, line + 4);
  await expect(readout).toHaveText('Tapped string 4, fret 2');
});

test('portrait shows the requested range; landscape shows 0 to 12 with no scroll', async ({
  page,
}) => {
  if (isLandscape(page)) {
    await open(page, 'range=0-12');
    const scroll = page.getByTestId('fretboard-scroll');
    await expect
      .poll(() => columnsInView(page, 12))
      .toEqual(Array.from({ length: 13 }, (_, f) => f));
    // Runs in the page; e2e is typed for Node, so the element's box sizes are declared here.
    type Box = { scrollWidth: number; clientWidth: number };
    expect(
      await scroll.evaluate(
        (el) => (el as unknown as Box).scrollWidth <= (el as unknown as Box).clientWidth,
      ),
    ).toBe(true);
    expect(await noHorizontalOverflow(page)).toBe(true);

    // A 24-fret board shows 0 to 12 first and scrolls for the rest.
    await open(page, 'range=0-24');
    await expect.poll(() => columnInView(page, 12)).toBe(true);
    expect(await columnInView(page, 0)).toBe(true);
    expect(await columnInView(page, 24)).toBe(false);
    // Mobile WebKit has no mouse wheel and Playwright no touch swipe, so pan the way a keyboard
    // user would: End moves focus to fret 24 and the board scrolls it into view.
    await page.getByRole('button', { name: 'String 1, fret 0' }).focus();
    await page.keyboard.press('End');
    await expect(page.getByRole('button', { name: 'String 1, fret 24' })).toBeFocused();
    await expect.poll(() => columnInView(page, 24)).toBe(true);
  } else {
    await open(page, 'range=0-24&focus=9-10');
    await expect.poll(() => columnInView(page, 9)).toBe(true);
    expect(await columnInView(page, 10)).toBe(true);
    const shown = await columnsInView(page, 24);
    expect(shown.length).toBeGreaterThanOrEqual(5);
    expect(shown.length).toBeLessThanOrEqual(7);
    await expect(
      page.getByRole('img', { name: /^Frets \d+ to \d+ of 0 to 24 in view$/ }),
    ).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
  }
});

test('rotating keeps the same fret in view', async ({ page }) => {
  await open(page, 'range=0-24&focus=16-16');
  await expect.poll(() => columnInView(page, 16)).toBe(true);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: height, height: width });
  await expect.poll(() => columnInView(page, 16)).toBe(true);
  await page.setViewportSize({ width, height });
  await expect.poll(() => columnInView(page, 16)).toBe(true);
});

test('in portrait a long range turns vertical with no sideways scroll, and back', async ({
  page,
}) => {
  await open(page, 'range=0-12');
  const toggle = page.getByRole('button', { name: 'Vertical view' });
  const svg = page.getByTestId('fretboard-svg');
  const tall = async () => {
    const b = (await svg.boundingBox())!;
    return b.height > b.width;
  };
  if (isLandscape(page)) {
    // 0 to 12 fits across a landscape screen, so there is nothing to turn.
    await expect(page.locator('[data-fret-column]')).toHaveCount(13);
    await expect(toggle).toHaveCount(0);
    return;
  }
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/view=vertical/);
  await expect.poll(tall).toBe(true);
  type Box = { scrollWidth: number; clientWidth: number };
  const scroll = page.getByTestId('fretboard-scroll');
  expect(
    await scroll.evaluate(
      (el) => (el as unknown as Box).scrollWidth <= (el as unknown as Box).clientWidth,
    ),
  ).toBe(true);
  expect(await noHorizontalOverflow(page)).toBe(true);
  // Every fret is on screen across; the page scrolls down to the high ones.
  const width = page.viewportSize()!.width;
  for (const col of await page.locator('[data-fret-column]').all()) {
    const b = (await col.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
  }
  await page.getByRole('button', { name: 'String 6, fret 12' }).tap();
  await expect(page.getByTestId('tap-readout')).toHaveText('Tapped string 6, fret 12');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(tall).toBe(false);
  await expect(page).not.toHaveURL(/view=vertical/);
});

test('the playground controls change the board', async ({ page }) => {
  await open(page, 'range=0-5');
  const lowest = page.locator('[data-open-label="6"]');
  await expect(lowest).toHaveText('E');
  await page.getByRole('button', { name: 'FACGCE' }).click();
  await expect(lowest).toHaveText('F');
  await expect(page).toHaveURL(/tuning=facgce/);
  await page.getByRole('button', { name: '0–24' }).click();
  await expect(page.locator('[data-fret-column]')).toHaveCount(25);
  await page.getByRole('button', { name: 'A minor pentatonic box 1' }).click();
  await expect(page.locator('[data-marker]')).not.toHaveCount(0);
});
