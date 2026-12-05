import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { App } from './App';

it('renders the placeholder home in a real browser', async () => {
  const screen = await render(<App />);
  const heading = screen.getByRole('heading', { level: 1, name: 'Open Strings' });

  await expect.element(heading).toBeVisible();
  // Real layout and real CSS (Tailwind + tokens): neither exists under jsdom.
  const element = heading.element();
  expect(element.getBoundingClientRect().height).toBeGreaterThan(0);
  expect(getComputedStyle(element).fontSize).toBe('28px');
});

it('runs at the phone portrait viewport', () => {
  expect([window.innerWidth, window.innerHeight]).toEqual([390, 844]);
});
