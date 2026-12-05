import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../index.css';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { smallTapTargets } from './testing/tapTargets';

function Harness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open settings</Button>
      <Sheet
        open={open}
        title="Settings"
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
      >
        <p>Pick a tuning.</p>
        <Button>Standard</Button>
        <Button>Drop D</Button>
      </Sheet>
    </>
  );
}

describe('Sheet', () => {
  it('renders nothing visible while closed', async () => {
    const screen = await render(<Harness />);
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens as a modal dialog named by its title', async () => {
    const screen = await render(<Harness />);
    await screen.getByRole('button', { name: 'Open settings' }).click();
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole('heading', { name: 'Settings' })).toBeVisible();
    // A modal dialog makes the rest of the page inert: the opener can't be reached.
    expect(dialog.element().matches(':modal')).toBe(true);
  });

  it('moves focus into the sheet when it opens', async () => {
    const screen = await render(<Harness />);
    await screen.getByRole('button', { name: 'Open settings' }).click();
    const dialog = screen.getByRole('dialog').element();
    await expect.poll(() => dialog.contains(document.activeElement)).toBe(true);
  });

  it('keeps Tab inside the sheet', async () => {
    const screen = await render(<Harness />);
    await screen.getByRole('button', { name: 'Open settings' }).click();
    const dialog = screen.getByRole('dialog').element();
    for (let i = 0; i < 6; i++) {
      await userEvent.tab();
      const active = document.activeElement;
      // Focus may pass through the browser chrome between cycles, never onto the page behind.
      if (active && active !== document.body) expect(dialog.contains(active)).toBe(true);
    }
  });

  it('closes on Escape and returns focus to the opener', async () => {
    const onClose = vi.fn();
    const screen = await render(<Harness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Open settings' });
    await opener.click();
    await expect.element(screen.getByRole('dialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
  });

  it('closes from its close button', async () => {
    const onClose = vi.fn();
    const screen = await render(<Harness onClose={onClose} />);
    await screen.getByRole('button', { name: 'Open settings' }).click();
    await screen.getByRole('button', { name: 'Close' }).click();
    expect(onClose).toHaveBeenCalledTimes(1);
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes when the backdrop is tapped, not when the panel is', async () => {
    const onClose = vi.fn();
    const screen = await render(<Harness onClose={onClose} />);
    await screen.getByRole('button', { name: 'Open settings' }).click();
    await screen.getByText('Pick a tuning.').click();
    expect(onClose).not.toHaveBeenCalled();
    // The top of the screen is backdrop: the sheet sits at the bottom.
    await screen.getByRole('dialog').click({ position: { x: 195, y: 10 } });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sits at the bottom of the screen with 44 px tap targets', async () => {
    const screen = await render(<Harness />);
    await screen.getByRole('button', { name: 'Open settings' }).click();
    const panel = screen.getByTestId('sheet-panel').element();
    // Polled: it slides up into place.
    await expect
      .poll(() => Math.round(panel.getBoundingClientRect().bottom))
      .toBe(window.innerHeight);
    expect(smallTapTargets(screen.getByRole('dialog').element())).toEqual([]);
  });
});
