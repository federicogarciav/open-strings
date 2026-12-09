import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../index.css';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { HeartIcon } from './icons';
import { countTapTargets, smallTapTargets } from './testing/tapTargets';

// What a CSS color reference computes to, for comparing against rendered styles.
const resolve = (color: string, prop: 'color' | 'backgroundColor') => {
  const probe = document.createElement('div');
  probe.style[prop] = color;
  document.body.append(probe);
  const value = getComputedStyle(probe)[prop];
  probe.remove();
  return value;
};

describe('Button', () => {
  it.each(['primary', 'secondary', 'ghost'] as const)('renders the %s variant', async (variant) => {
    const screen = await render(<Button variant={variant}>Continue</Button>);
    const button = screen.getByRole('button', { name: 'Continue' });
    await expect.element(button).toBeVisible();
    await expect.element(button).toHaveAttribute('data-variant', variant);
    await expect.element(button).toHaveAttribute('type', 'button');
  });

  it('is ivory on ebony ink for the primary variant', async () => {
    const screen = await render(<Button>Check</Button>);
    const style = getComputedStyle(screen.getByRole('button').element());
    expect(style.backgroundColor).toBe(resolve('var(--text)', 'backgroundColor'));
    expect(style.color).toBe(resolve('var(--on-primary)', 'color'));
    expect(Number(style.fontWeight)).toBeGreaterThanOrEqual(600);
    // Section 7: 6 px corners, no drop shadow.
    expect(style.borderRadius).toBe('6px');
    expect(style.boxShadow).toBe('none');
  });

  it('fires onClick on click, Enter and Space', async () => {
    const onClick = vi.fn();
    const screen = await render(<Button onClick={onClick}>Go</Button>);
    await userEvent.tab();
    await expect.element(screen.getByRole('button')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);

    await screen.getByRole('button').click();
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('shows a visible focus ring when focused with the keyboard', async () => {
    const screen = await render(<Button>Go</Button>);
    await userEvent.tab();
    const style = getComputedStyle(screen.getByRole('button').element());
    expect(style.outlineStyle).not.toBe('none');
    expect(parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
  });

  it('does nothing when disabled and is skipped by Tab', async () => {
    const onClick = vi.fn();
    const screen = await render(
      <>
        <Button disabled onClick={onClick}>
          Locked
        </Button>
        <Button>Next</Button>
      </>,
    );
    const locked = screen.getByRole('button', { name: 'Locked' });
    await expect.element(locked).toBeDisabled();
    await locked.click({ force: true });
    expect(onClick).not.toHaveBeenCalled();
    await userEvent.tab();
    await expect.element(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
  });

  it('can stretch to the full width', async () => {
    const screen = await render(
      <div style={{ width: 300 }}>
        <Button block>Wide</Button>
      </div>,
    );
    expect(screen.getByRole('button').element().getBoundingClientRect().width).toBe(300);
  });

  it('keeps every variant at least 44 px, even with a one-letter label', async () => {
    const screen = await render(
      <>
        <Button>A</Button>
        <Button variant="secondary">B</Button>
        <Button variant="ghost">C</Button>
      </>,
    );
    expect(countTapTargets(screen.container)).toBe(3);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('IconButton', () => {
  it('is named by its label and hides the icon from assistive tech', async () => {
    const screen = await render(
      <IconButton label="Hearts">
        <HeartIcon />
      </IconButton>,
    );
    const button = screen.getByRole('button', { name: 'Hearts' });
    await expect.element(button).toBeVisible();
    expect(button.element().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('reports a toggle state when pressed is given', async () => {
    const screen = await render(
      <IconButton label="Sound" pressed>
        <HeartIcon />
      </IconButton>,
    );
    await expect
      .element(screen.getByRole('button', { name: 'Sound' }))
      .toHaveAttribute('aria-pressed', 'true');
  });

  it('fires onClick from the keyboard', async () => {
    const onClick = vi.fn();
    await render(
      <IconButton label="Close" onClick={onClick}>
        <HeartIcon />
      </IconButton>,
    );
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is at least 44x44 px', async () => {
    const screen = await render(
      <IconButton label="Close">
        <HeartIcon />
      </IconButton>,
    );
    expect(countTapTargets(screen.container)).toBe(1);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

// F16.1: disabled reads as inert paper, not faded ink.
it('draws a disabled primary button in surface-2 and muted text', async () => {
  const screen = await render(<Button disabled>Check</Button>);
  const style = getComputedStyle(screen.getByRole('button', { name: 'Check' }).element());
  expect(style.backgroundColor).toBe(resolve('var(--surface-2)', 'backgroundColor'));
  expect(style.color).toBe(resolve('var(--text-muted)', 'color'));
  expect(style.opacity).toBe('1');
});
