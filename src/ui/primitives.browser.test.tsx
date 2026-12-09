import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../index.css';
import { Card } from './Card';
import { Chip } from './Chip';
import { HeartBar } from './HeartBar';
import { ProgressBar } from './ProgressBar';
import { MotionProvider } from './motion';
import { StreakFlame } from './StreakFlame';
import { Toast } from './Toast';
import { XpBadge } from './XpBadge';
import { countTapTargets, smallTapTargets } from './testing/tapTargets';

// What a CSS color reference computes to, for comparing against rendered styles.
const resolve = (color: string) => {
  const probe = document.createElement('div');
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
};

describe('Card', () => {
  it('renders its content on the surface color', async () => {
    const screen = await render(<Card>Lesson 1</Card>);
    const card = screen.getByText('Lesson 1').element();
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--surface)';
    document.body.append(probe);
    expect(getComputedStyle(card).backgroundColor).toBe(getComputedStyle(probe).backgroundColor);
    // Section 7: hairline border, no drop shadow, 6 px corners.
    expect(getComputedStyle(card).boxShadow).toBe('none');
    expect(getComputedStyle(card).borderTopWidth).toBe('1px');
    expect(getComputedStyle(card).borderRadius).toBe('6px');
    probe.remove();
  });

  it('can render as a labelled section', async () => {
    const screen = await render(<Card label="Today">Body</Card>);
    await expect.element(screen.getByRole('region', { name: 'Today' })).toBeVisible();
  });
});

describe('Chip', () => {
  it('renders a static label when it has no action', async () => {
    const screen = await render(<Chip>Drop D</Chip>);
    await expect.element(screen.getByText('Drop D')).toBeVisible();
    expect(screen.container.querySelector('button')).toBeNull();
  });

  it('shows the degree color as a swatch and keeps the label in ink', async () => {
    const screen = await render(
      <>
        <Chip degree="b3">b3</Chip>
        <Chip degree="1">1</Chip>
      </>,
    );
    const [third, root] = [...screen.container.querySelectorAll('[data-degree-swatch]')];
    const bg = (el: Element | undefined) => getComputedStyle(el!).backgroundColor;
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--degree-third)';
    document.body.append(probe);
    expect(bg(third)).toBe(getComputedStyle(probe).backgroundColor);
    probe.remove();
    expect(bg(root)).not.toBe(bg(third));
    // Roots keep their square shape here too (section 7).
    expect(parseFloat(getComputedStyle(root!).borderRadius)).toBeLessThan(
      parseFloat(getComputedStyle(third!).borderRadius),
    );
    expect(getComputedStyle(screen.getByText('b3').element()).color).toBe(resolve('var(--text)'));
  });

  it('is a toggle button when it has an action', async () => {
    const onClick = vi.fn();
    const screen = await render(
      <>
        <Chip selected onClick={onClick}>
          Standard
        </Chip>
        <Chip selected={false} onClick={onClick}>
          FACGCE
        </Chip>
      </>,
    );
    const standard = screen.getByRole('button', { name: 'Standard' });
    await expect.element(standard).toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('button', { name: 'FACGCE' }))
      .toHaveAttribute('aria-pressed', 'false');
    await standard.click();
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('is at least 44 px when tappable', async () => {
    const screen = await render(<Chip onClick={() => {}}>5</Chip>);
    expect(countTapTargets(screen.container)).toBe(1);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('ProgressBar', () => {
  it.each([
    [0, '0'],
    [0.4, '40'],
    [1, '100'],
  ])('reports %s as %s percent', async (value, percent) => {
    const screen = await render(<ProgressBar value={value} label="Lesson progress" />);
    const bar = screen.getByRole('progressbar', { name: 'Lesson progress' });
    await expect.element(bar).toHaveAttribute('aria-valuenow', percent);
    await expect.element(bar).toHaveAttribute('aria-valuemin', '0');
    await expect.element(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('fills the matching share of its width', async () => {
    const screen = await render(
      <div style={{ width: 200 }}>
        <ProgressBar value={0.25} label="Progress" />
      </div>,
    );
    const fill = screen.getByTestId('progress-fill').element().getBoundingClientRect();
    expect(fill.width).toBeCloseTo(50, 0);
  });

  it('on wood, the string is ivory (F16.2)', async () => {
    const screen = await render(<ProgressBar value={0.5} label="Lesson" onWood />);
    const fill = getComputedStyle(screen.getByTestId('progress-fill').element());
    const ivory = getComputedStyle(document.documentElement).getPropertyValue('--on-primary');
    const probe = document.createElement('div');
    probe.style.color = ivory;
    document.body.append(probe);
    expect(fill.backgroundColor).toBe(getComputedStyle(probe).color);
    probe.remove();
  });

  it('clamps values outside 0 to 1', async () => {
    const screen = await render(
      <>
        <ProgressBar value={-0.5} label="Low" />
        <ProgressBar value={3} label="High" />
      </>,
    );
    await expect
      .element(screen.getByRole('progressbar', { name: 'Low' }))
      .toHaveAttribute('aria-valuenow', '0');
    await expect
      .element(screen.getByRole('progressbar', { name: 'High' }))
      .toHaveAttribute('aria-valuenow', '100');
  });
});

describe('HeartBar', () => {
  it.each([
    [5, 5],
    [3, 5],
    [0, 5],
  ])('shows %s of %s hearts', async (hearts, max) => {
    const screen = await render(<HeartBar hearts={hearts} max={max} />);
    await expect
      .element(screen.getByRole('img', { name: `${hearts} of ${max} hearts` }))
      .toBeVisible();
    expect(screen.container.querySelectorAll('[data-heart="full"]')).toHaveLength(hearts);
    expect(screen.container.querySelectorAll('[data-heart="empty"]')).toHaveLength(max - hearts);
  });

  it('defaults to 5 hearts and clamps out-of-range counts', async () => {
    const screen = await render(<HeartBar hearts={9} />);
    await expect.element(screen.getByRole('img', { name: '5 of 5 hearts' })).toBeVisible();
  });

  it('draws full hearts in the error color', async () => {
    const screen = await render(<HeartBar hearts={1} max={2} />);
    const full = screen.container.querySelector('[data-heart="full"]')!;
    expect(getComputedStyle(full).color).toBe(resolve('var(--error)'));
  });
});

describe('XpBadge', () => {
  it('shows the XP with tabular numbers', async () => {
    const screen = await render(<XpBadge xp={1250} />);
    const badge = screen.getByText('1,250 XP');
    await expect.element(badge).toBeVisible();
    expect(getComputedStyle(badge.element()).fontVariantNumeric).toContain('tabular-nums');
  });

  it('can show a gain', async () => {
    const screen = await render(<XpBadge xp={15} gain />);
    await expect.element(screen.getByText('+15 XP')).toBeVisible();
  });
});

describe('StreakFlame', () => {
  it('shows the day count and its meaning', async () => {
    const screen = await render(<StreakFlame days={7} active />);
    await expect.element(screen.getByRole('img', { name: '7 day streak' })).toBeVisible();
    await expect.element(screen.getByText('7')).toBeVisible();
  });

  it('lights the flame in the streak color when today is done and mutes it when not', async () => {
    const screen = await render(
      <>
        <StreakFlame days={3} active />
        <StreakFlame days={3} active={false} />
      </>,
    );
    const [lit, unlit] = [...screen.container.querySelectorAll('[role="img"]')];
    const flame = (el: Element | undefined) => getComputedStyle(el!.querySelector('svg')!).color;
    expect(flame(lit)).toBe(resolve('var(--streak)'));
    expect(flame(unlit)).toBe(resolve('var(--text-muted)'));
    // The count is text: always ink, which passes AA where the orange would not.
    expect(getComputedStyle(lit!).color).toBe(resolve('var(--text)'));
    expect(unlit!.getAttribute('aria-label')).toBe('3 day streak, not extended today');
  });

  it('reads well for one day', async () => {
    const screen = await render(<StreakFlame days={1} active />);
    await expect.element(screen.getByRole('img', { name: '1 day streak' })).toBeVisible();
  });
});

describe('Toast', () => {
  it.each([
    ['info', 'status'],
    ['success', 'status'],
    ['error', 'alert'],
  ] as const)('announces a %s toast as %s', async (tone, role) => {
    const screen = await render(<Toast tone={tone} message="Saved" />);
    await expect.element(screen.getByRole(role)).toHaveTextContent('Saved');
  });

  it('can be dismissed with a 44 px button', async () => {
    const onDismiss = vi.fn();
    const screen = await render(<Toast message="Backup saved" onDismiss={onDismiss} />);
    expect(countTapTargets(screen.container)).toBe(1);
    expect(smallTapTargets(screen.container)).toEqual([]);
    await screen.getByRole('button', { name: 'Dismiss' }).click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('keeps its timer when the parent re-renders with a new onDismiss', async () => {
    vi.useFakeTimers();
    try {
      const calls: string[] = [];
      // A parent that re-renders often passes a fresh arrow each time.
      const screen = await render(
        <Toast message="Hi" duration={3000} onDismiss={() => calls.push('first')} />,
      );
      vi.advanceTimersByTime(2000);
      await screen.rerender(
        <Toast message="Hi" duration={3000} onDismiss={() => calls.push('second')} />,
      );
      vi.advanceTimersByTime(1000);
      // Dismissed on schedule, through the latest callback.
      expect(calls).toEqual(['second']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('dismisses itself after its duration', async () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      await render(<Toast message="Hi" duration={3000} onDismiss={onDismiss} />);
      vi.advanceTimersByTime(2999);
      expect(onDismiss).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

// F16.1: the fill grows on the compositor, never by animating its width.
it('fills the progress bar with transform, not width', async () => {
  const screen = await render(
    <MotionProvider reduceMotion={false}>
      <ProgressBar value={0.5} label="Progress" />
    </MotionProvider>,
  );
  const style = getComputedStyle(screen.getByTestId('progress-fill').element());
  const props = style.transitionProperty.split(', ');
  expect(props).toContain('transform');
  expect(props).not.toContain('width');
  expect(style.transform).not.toBe('none');
});

// F16.1: a chip in a scrolling row keeps its width.
it('does not shrink a chip in a narrow row', async () => {
  const screen = await render(
    <div style={{ display: 'flex', width: 60, overflowX: 'auto' }}>
      <Chip onClick={() => {}}>F#dim</Chip>
      <Chip onClick={() => {}}>Bdim</Chip>
    </div>,
  );
  const chip = screen.getByRole('button', { name: 'F#dim' }).element();
  expect(chip.scrollWidth).toBeLessThanOrEqual(chip.clientWidth);
});
