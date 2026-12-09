import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../index.css';
import { usePwaStore } from '../pwa';
import { smallTapTargets } from '../ui/testing/tapTargets';
import { App } from './App';

// docs/PLAN.md F15.1. The service worker itself is covered by e2e/pwa and e2e/offline.

beforeEach(() => {
  window.location.hash = '';
  usePwaStore.setState({ reload: null });
});

afterEach(async () => {
  window.location.hash = '';
  usePwaStore.setState({ reload: null });
  await page.viewport(390, 844);
});

describe('new version toast', () => {
  it('is absent while there is nothing to update to', async () => {
    const screen = await render(<App />);
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
    expect(screen.getByText('New version available').elements()).toHaveLength(0);
  });

  it('offers a reload once a new version is waiting', async () => {
    const reload = vi.fn();
    const screen = await render(<App />);
    usePwaStore.setState({ reload });

    await expect.element(screen.getByText('New version available')).toBeVisible();
    const button = screen.getByRole('button', { name: 'Reload' });
    expect(smallTapTargets(button.element().parentElement!)).toEqual([]);
    await button.click();

    expect(reload).toHaveBeenCalledOnce();
  });

  it('can be dismissed without reloading', async () => {
    const reload = vi.fn();
    const screen = await render(<App />);
    usePwaStore.setState({ reload });

    await screen.getByRole('button', { name: 'Dismiss' }).click();

    await expect.element(screen.getByText('New version available')).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not cover the backup messages on Profile', async () => {
    usePwaStore.setState({ reload: vi.fn() });
    window.location.hash = '#/profile';
    const screen = await render(<App />);
    await screen.getByRole('button', { name: 'Reset everything' }).click();
    await screen.getByRole('button', { name: 'Erase everything' }).click();
    const notice = screen.getByText('Everything was erased.');
    await expect.element(notice).toBeVisible();
    // The reset sheet slides out first (F16.7); measure once it has gone.
    await expect.poll(() => document.querySelector('dialog[open]')).toBeNull();

    const box = notice.element().getBoundingClientRect();
    const onTop = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    expect(notice.element().contains(onTop)).toBe(true);
  });

  it('waits for a tab screen, so a reload never cuts a lesson short', async () => {
    usePwaStore.setState({ reload: vi.fn() });
    window.location.hash = '#/lesson/u1-l1-seven-letters';
    const screen = await render(<App />);
    await expect.element(screen.getByRole('button', { name: 'Next' })).toBeVisible();

    expect(screen.getByText('New version available').elements()).toHaveLength(0);
  });

  it('stays off the full-screen neck of Jam on a phone in landscape', async () => {
    await page.viewport(844, 390);
    usePwaStore.setState({ reload: vi.fn() });
    window.location.hash = '#/jam';
    const screen = await render(<App />);
    await expect.element(screen.getByTestId('fretboard')).toBeVisible();

    expect(screen.getByText('New version available').elements()).toHaveLength(0);
  });
});
