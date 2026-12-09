import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { Confetti } from './Confetti';
import { GoalRing } from './GoalRing';
import { MotionProvider } from './motion';

// docs/PLAN.md F10.2: the daily goal ring and the confetti, both quiet when motion is reduced.

const arc = (el: Element) => el.querySelector<SVGCircleElement>('[data-testid="goal-arc"]')!;

/** The share of the ring drawn, from the arc's dash offset. */
function drawn(el: Element): number {
  const circle = arc(el);
  const length = Number(circle.getAttribute('stroke-dasharray'));
  const offset = Number(circle.getAttribute('stroke-dashoffset'));
  return Math.round(((length - offset) / length) * 100) / 100;
}

describe('GoalRing', () => {
  it("shows today's XP against the goal, as a progress bar for screen readers", async () => {
    const screen = await render(<GoalRing xp={12} goal={20} />);
    const ring = screen.getByRole('progressbar', { name: 'Daily goal' });
    await expect.element(ring).toHaveAttribute('aria-valuenow', '12');
    await expect.element(ring).toHaveAttribute('aria-valuemin', '0');
    await expect.element(ring).toHaveAttribute('aria-valuemax', '20');
    await expect.element(ring).toHaveAttribute('aria-valuetext', '12 of 20 XP today');
    expect(drawn(ring.element())).toBe(0.6);
  });

  it('is empty at 0 and full, never more, once the goal is reached', async () => {
    const empty = await render(<GoalRing xp={0} goal={10} />);
    expect(drawn(empty.getByRole('progressbar').element())).toBe(0);
    await empty.unmount();
    const over = await render(<GoalRing xp={75} goal={50} />);
    const ring = over.getByRole('progressbar');
    expect(drawn(ring.element())).toBe(1);
    await expect.element(ring).toHaveAttribute('aria-valuenow', '50');
    await expect.element(ring).toHaveAttribute('aria-valuetext', '75 of 50 XP today, goal reached');
    expect(ring.element().getAttribute('data-done')).toBe('true');
  });

  it('animates the arc, unless motion is reduced', async () => {
    const full = await render(<GoalRing xp={5} goal={10} />, {
      wrapper: ({ children }) => <MotionProvider reduceMotion={false}>{children}</MotionProvider>,
    });
    const moving = arc(full.getByRole('progressbar').element());
    expect(moving.getAttribute('data-motion')).toBe('full');
    // Section 7: it fades in (opacity), never by animating the stroke.
    expect(getComputedStyle(moving).animationName).toBe('fade-in');
    expect(getComputedStyle(moving).animationDuration).not.toBe('0s');
    expect(getComputedStyle(moving).transitionProperty).not.toContain('stroke');
    await full.unmount();

    const reduced = await render(<GoalRing xp={5} goal={10} />, {
      wrapper: ({ children }) => <MotionProvider reduceMotion>{children}</MotionProvider>,
    });
    const still = arc(reduced.getByRole('progressbar').element());
    expect(still.getAttribute('data-motion')).toBe('reduced');
    expect(getComputedStyle(still).animationName).toBe('none');
    expect(getComputedStyle(still).transitionDuration).toBe('0s');
  });

  it('is at least 44 px', async () => {
    const screen = await render(<GoalRing xp={5} goal={10} />);
    const box = screen.getByRole('progressbar').element().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });
});

const pieces = (el: Element) => [...el.querySelectorAll<HTMLElement>('[data-testid="confetti"] i')];

describe('Confetti', () => {
  const withMotion = (reduceMotion: boolean) => ({
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <MotionProvider reduceMotion={reduceMotion}>{children}</MotionProvider>
    ),
  });

  it('falls as animated pieces in the theme colors, hidden from screen readers', async () => {
    const screen = await render(<Confetti size="small" seed={1} />, withMotion(false));
    const box = screen.container.querySelector('[data-testid="confetti"]')!;
    expect(box.getAttribute('aria-hidden')).toBe('true');
    const all = pieces(screen.container);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((p) => p.getAnimations().length === 1)).toBe(true);
    expect(all.every((p) => p.style.backgroundColor.startsWith('var(--'))).toBe(true);
  });

  it('is bigger for a unit or a streak milestone than for a lesson', async () => {
    const small = await render(<Confetti size="small" seed={1} />, withMotion(false));
    const smallCount = pieces(small.container).length;
    await small.unmount();
    const big = await render(<Confetti size="big" seed={1} />, withMotion(false));
    expect(pieces(big.container).length).toBeGreaterThan(smallCount * 1.5);
  });

  it('the same seed gives the same confetti', async () => {
    const a = await render(<Confetti size="small" seed={7} />, withMotion(false));
    const first = pieces(a.container).map((p) => p.getAttribute('style'));
    await a.unmount();
    const b = await render(<Confetti size="small" seed={7} />, withMotion(false));
    expect(pieces(b.container).map((p) => p.getAttribute('style'))).toEqual(first);
  });

  it('with reduced motion there is no confetti and nothing animates', async () => {
    const screen = await render(<Confetti size="big" seed={1} />, withMotion(true));
    expect(pieces(screen.container)).toEqual([]);
    expect(document.getAnimations()).toEqual([]);
  });
});
