import { afterEach, expect, it } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { MemoryRouter, useLocation } from 'react-router';
import '../index.css';
import { resetStores, useSettingsStore } from '../storage';
import { DevFretboard } from './DevFretboard';

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/dev/fretboard${search}`]}>
      <DevFretboard />
      <Search />
    </MemoryRouter>,
  );

afterEach(async () => {
  resetStores();
  await cdp().send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
  await page.viewport(390, 844);
});

it('drops the question focus when a new fret range is picked', async () => {
  const screen = await renderAt('?range=0-24&focus=16-16');
  await screen.getByRole('button', { name: '0–5' }).click();
  const search = () => new URLSearchParams(screen.getByTestId('search').element().textContent!);
  await expect.poll(() => search().get('range')).toBe('0-5');
  expect(search().has('focus')).toBe(false);
});

it('keeps the board clear of a notch in landscape', async () => {
  await page.viewport(844, 390);
  // A notched phone in landscape: the sensor housing on the left, the rounded corner on the right.
  await cdp().send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 47, right: 47 } });
  const screen = await renderAt('?range=0-12');
  const main = screen.getByRole('main').element();
  expect(parseFloat(getComputedStyle(main).paddingLeft)).toBeGreaterThanOrEqual(47);
  expect(parseFloat(getComputedStyle(main).paddingRight)).toBeGreaterThanOrEqual(47);
  // The open-string labels, the leftmost thing on the board, start inside the safe area.
  const label = screen.container.querySelector('[data-open-label="1"]')!;
  expect(label.getBoundingClientRect().left).toBeGreaterThanOrEqual(47);
});

it('keeps its usual 16 px margin on a phone without a notch', async () => {
  const screen = await renderAt('?range=0-5');
  const main = screen.getByRole('main').element();
  expect(getComputedStyle(main).paddingLeft).toBe('16px');
  expect(getComputedStyle(main).paddingRight).toBe('16px');
});

it('starts from the tuning setting when the URL names none', async () => {
  useSettingsStore.setState({
    settings: { ...useSettingsStore.getState().settings, tuning: 'facgce' },
  });
  const screen = await renderAt('?range=0-5');
  const tunings = screen.getByRole('group', { name: 'Tuning' });
  await expect
    .element(tunings.getByRole('button', { name: 'FACGCE' }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(tunings.getByRole('button', { name: 'Standard' }))
    .toHaveAttribute('aria-pressed', 'false');
  // The open strings drawn are FACGCE's: F on string 6.
  expect(screen.container.querySelector('[data-open-label="6"]')!.textContent).toBe('F');
});

it('lets the URL override the tuning setting', async () => {
  useSettingsStore.setState({
    settings: { ...useSettingsStore.getState().settings, tuning: 'facgce' },
  });
  const screen = await renderAt('?range=0-5&tuning=dropD');
  await expect
    .element(screen.getByRole('group', { name: 'Tuning' }).getByRole('button', { name: 'Drop D' }))
    .toHaveAttribute('aria-pressed', 'true');
});
