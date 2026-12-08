import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { App } from './App';

// Jam is its own chunk (docs/PLAN.md F15.3), so it can fail to arrive on a bad connection.
vi.mock('../features/jam/JamScreen', () => {
  throw new Error('offline');
});

afterEach(() => {
  window.location.hash = '';
});

describe('Jam that did not load', () => {
  it('says so and offers a reload, with the tabs still there', async () => {
    window.location.hash = '#/jam';
    const screen = await render(<App />);

    await expect.element(screen.getByRole('heading', { name: "Jam didn't load" })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect.element(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
});
