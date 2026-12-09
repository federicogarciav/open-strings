import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { MotionProvider } from './motion';
import { Switch } from './Switch';

/** Every transition duration inside the switch, in seconds. */
const durations = (root: Element) =>
  [root, ...root.querySelectorAll('*')].flatMap((el) =>
    getComputedStyle(el)
      .transitionDuration.split(',')
      .map((d) => parseFloat(d)),
  );

describe('Switch motion', () => {
  it('slides when motion is on', async () => {
    const screen = await render(
      <MotionProvider reduceMotion={false}>
        <Switch label="Sound" checked={false} onChange={() => {}} />
      </MotionProvider>,
    );
    expect(Math.max(...durations(screen.getByRole('switch').element()))).toBeGreaterThan(0);
  });

  it('does not move with the app setting to reduce motion', async () => {
    const screen = await render(
      <MotionProvider reduceMotion>
        <Switch label="Sound" checked={false} onChange={() => {}} />
      </MotionProvider>,
    );
    expect(durations(screen.getByRole('switch').element()).every((d) => d === 0)).toBe(true);
  });
});

// F16.1: the thumb slides on the compositor, never by animating `left`.
it('moves its thumb with transform only', async () => {
  const screen = await render(
    <MotionProvider reduceMotion={false}>
      <Switch label="Sound" checked={false} onChange={() => {}} />
    </MotionProvider>,
  );
  const root = screen.getByRole('switch').element();
  const props = [root, ...root.querySelectorAll('*')].flatMap((el) =>
    getComputedStyle(el).transitionProperty.split(', '),
  );
  expect(props).toContain('transform');
  expect(props).not.toContain('left');
});
