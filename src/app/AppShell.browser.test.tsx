import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../index.css';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { App } from './App';

const TABS = [
  ['Learn', '#/learn'],
  ['Practice', '#/practice'],
  ['Jam', '#/jam'],
  ['Profile', '#/profile'],
] as const;

beforeEach(() => {
  window.location.hash = '';
});

afterEach(async () => {
  window.location.hash = '';
  await page.viewport(390, 844);
});

describe('tab bar', () => {
  it('shows the four tabs in a labelled navigation bar', async () => {
    const screen = await render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await expect.element(nav).toBeVisible();
    const links = nav.getByRole('link').elements();
    expect(links.map((link) => link.textContent?.trim())).toEqual(TABS.map(([name]) => name));
  });

  it('opens on the Learn tab', async () => {
    const screen = await render(<App />);
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
    expect(window.location.hash).toBe('#/learn');
    await expect
      .element(screen.getByRole('link', { name: 'Learn' }))
      .toHaveAttribute('aria-current', 'page');
  });

  it.each(TABS)('tapping %s changes the route and the active tab', async (name, hash) => {
    const screen = await render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    // Start somewhere else, so every tab (Learn included) is a real change.
    await nav.getByRole('link', { name: name === 'Profile' ? 'Jam' : 'Profile' }).click();

    await nav.getByRole('link', { name }).click();

    expect(window.location.hash).toBe(hash);
    await expect.element(screen.getByRole('heading', { level: 1, name })).toBeVisible();
    for (const [other] of TABS) {
      const link = nav.getByRole('link', { name: other });
      if (other === name) await expect.element(link).toHaveAttribute('aria-current', 'page');
      else await expect.element(link).not.toHaveAttribute('aria-current');
    }
  });

  it('marks the active tab visibly, not only for screen readers', async () => {
    const screen = await render(<App />);
    const color = (name: string) =>
      getComputedStyle(screen.getByRole('link', { name }).element()).color;
    await expect
      .element(screen.getByRole('link', { name: 'Learn' }))
      .toHaveAttribute('aria-current', 'page');
    expect(color('Learn')).not.toBe(color('Practice'));
  });

  it('has 44 px tap targets and sits at the bottom of the screen', async () => {
    const screen = await render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main' }).element();
    expect(countTapTargets(nav)).toBe(4);
    expect(smallTapTargets(nav)).toEqual([]);
    expect(Math.round(nav.getBoundingClientRect().bottom)).toBe(window.innerHeight);
  });

  it('redirects an unknown route to Learn', async () => {
    window.location.hash = '#/nowhere';
    const screen = await render(<App />);
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
    expect(window.location.hash).toBe('#/learn');
  });
});

describe('orientation', () => {
  it('hides the tab bar on Jam in landscape', async () => {
    window.location.hash = '#/jam';
    await page.viewport(844, 390);
    const screen = await render(<App />);
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Jam' })).toBeVisible();
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  // A desktop browser window is wider than tall too, but it is not a phone on its side: hiding
  // the bar there left Jam with no way back to the other tabs.
  it.each([
    ['a desktop window', 1280, 720],
    ['a large desktop window', 2400, 1300],
    ['a tablet on its side', 1024, 768],
  ])('keeps the tab bar on Jam in %s', async (_, width, height) => {
    window.location.hash = '#/jam';
    await page.viewport(width, height);
    const screen = await render(<App />);
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Jam' })).toBeVisible();
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  it('keeps the tab bar on Jam in portrait', async () => {
    window.location.hash = '#/jam';
    const screen = await render(<App />);
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  it('keeps the tab bar on other tabs in landscape', async () => {
    await page.viewport(844, 390);
    const screen = await render(<App />);
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  it('brings the tab bar back when Jam rotates to portrait', async () => {
    window.location.hash = '#/jam';
    await page.viewport(844, 390);
    const screen = await render(<App />);
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    await page.viewport(390, 844);
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
});

describe('dev UI showcase', () => {
  it('is served at #/dev/ui without the tab bar', async () => {
    window.location.hash = '#/dev/ui';
    const screen = await render(<App />);
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'UI showcase' }))
      .toBeVisible();
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  it('shows every primitive, and all its tap targets are at least 44 px', async () => {
    window.location.hash = '#/dev/ui';
    const screen = await render(<App />);
    for (const name of [
      'Button',
      'IconButton',
      'Card',
      'Chip',
      'ProgressBar',
      'HeartBar',
      'XpBadge',
      'StreakFlame',
      'Sheet',
      'Toast',
    ]) {
      await expect.element(screen.getByRole('heading', { level: 2, name })).toBeVisible();
    }
    expect(countTapTargets(screen.container)).toBeGreaterThan(10);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });

  it('opens the sheet demo', async () => {
    window.location.hash = '#/dev/ui';
    const screen = await render(<App />);
    await screen.getByRole('button', { name: 'Open sheet' }).click();
    await expect.element(screen.getByRole('dialog')).toBeVisible();
  });
});
