import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, renderHook } from 'vitest-browser-react';
import '../index.css';
import { Button } from './Button';
import { MotionProvider, useReducedMotion } from './motion';
import { ProgressBar } from './ProgressBar';
import { Sheet } from './Sheet';
import { Toast } from './Toast';

type Listener = (event: { matches: boolean }) => void;

// A controllable prefers-reduced-motion query.
function fakeReducedMotion(initial: boolean) {
  let matches = initial;
  const listeners = new Set<Listener>();
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return query === '(prefers-reduced-motion: reduce)' && matches;
        },
        media: query,
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
      }) as unknown as MediaQueryList,
  );
  return (next: boolean) => {
    matches = next;
    listeners.forEach((l) => l({ matches }));
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useReducedMotion', () => {
  it('follows the OS setting', async () => {
    const setOs = fakeReducedMotion(false);
    const { result, act } = await renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    await act(() => setOs(true));
    expect(result.current).toBe(true);
  });

  it('lets an app setting override the OS', async () => {
    fakeReducedMotion(false);
    const { result } = await renderHook(() => useReducedMotion(), {
      wrapper: ({ children }) => <MotionProvider reduceMotion>{children}</MotionProvider>,
    });
    expect(result.current).toBe(true);
  });

  it('an explicit false keeps motion on even if the OS asks for less', async () => {
    fakeReducedMotion(true);
    const { result } = await renderHook(() => useReducedMotion(), {
      wrapper: ({ children }) => <MotionProvider reduceMotion={false}>{children}</MotionProvider>,
    });
    expect(result.current).toBe(false);
  });
});

describe('primitives respect reduceMotion', () => {
  const durations = (el: Element) => {
    const style = getComputedStyle(el);
    return [style.transitionDuration, style.animationDuration].flatMap((d) =>
      d.split(',').map((part) => parseFloat(part)),
    );
  };

  it('animates within 150 to 250 ms by default', async () => {
    fakeReducedMotion(false);
    const screen = await render(<ProgressBar value={0.5} label="P" />);
    const fill = screen.getByTestId('progress-fill').element();
    // The --dur-base token (section 7).
    expect(getComputedStyle(fill).transitionDuration).toBe('0.18s');
    const moving = durations(fill).filter((d) => d > 0);
    expect(moving.length).toBeGreaterThan(0);
    for (const seconds of moving) {
      expect(seconds).toBeGreaterThanOrEqual(0.15);
      expect(seconds).toBeLessThanOrEqual(0.25);
    }
  });

  it.each([
    ['ProgressBar', () => <ProgressBar value={0.5} label="P" />, 'progress-fill'],
    ['Toast', () => <Toast message="Hi" />, 'toast'],
    [
      'Sheet',
      () => (
        <Sheet open title="T" onClose={() => {}}>
          x
        </Sheet>
      ),
      'sheet-panel',
    ],
  ] as const)('%s has no transition or animation when motion is reduced', async (_, ui, id) => {
    fakeReducedMotion(false);
    const screen = await render(<MotionProvider reduceMotion>{ui()}</MotionProvider>);
    const el = screen.getByTestId(id).element();
    expect(el.getAttribute('data-motion')).toBe('reduced');
    expect(durations(el).every((d) => d === 0)).toBe(true);
  });

  it.each([
    ['Toast', () => <Toast message="Hi" />, 'toast'],
    [
      'Sheet',
      () => (
        <Sheet open title="T" onClose={() => {}}>
          x
        </Sheet>
      ),
      'sheet-panel',
    ],
  ] as const)('%s animates in when motion is allowed', async (_, ui, id) => {
    fakeReducedMotion(false);
    const screen = await render(ui());
    const el = screen.getByTestId(id).element();
    expect(el.getAttribute('data-motion')).toBe('full');
    expect(getComputedStyle(el).animationName).toBe('rise-in');
  });
});

// F16.1: CSS only sees the OS setting, so the app setting has to stop transitions itself.
it('stops color transitions under the app setting to reduce motion', async () => {
  const screen = await render(
    <MotionProvider reduceMotion>
      <Button>Check</Button>
    </MotionProvider>,
  );
  const style = getComputedStyle(screen.getByRole('button').element());
  expect(parseFloat(style.transitionDuration)).toBe(0);
});

// F16.7: the new exits. Each runs with motion on and none runs with motion reduced.
describe('F16.7 exits', () => {
  function SheetHost({ open }: { open: boolean }) {
    return (
      <Sheet open={open} title="Sheet" onClose={() => {}}>
        <p>Body</p>
      </Sheet>
    );
  }

  it.each([false, true])(
    'a closing sheet slides out unless motion is reduced (%s)',
    async (reduce) => {
      const screen = await render(
        <MotionProvider reduceMotion={reduce}>
          <SheetHost open />
        </MotionProvider>,
      );
      await screen.rerender(
        <MotionProvider reduceMotion={reduce}>
          <SheetHost open={false} />
        </MotionProvider>,
      );
      const panel = screen.getByTestId('sheet-panel').element();
      if (reduce) {
        expect(document.querySelector('dialog')!.open).toBe(false);
        expect(document.getAnimations()).toEqual([]);
      } else {
        expect(getComputedStyle(panel).animationName).toBe('sink-out');
        await expect.poll(() => document.querySelector('dialog')!.open).toBe(false);
      }
    },
  );

  it.each([false, true])(
    'a toast fades out before its time is up unless motion is reduced (%s)',
    async (reduce) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const onDismiss = vi.fn();
        const screen = await render(
          <MotionProvider reduceMotion={reduce}>
            <Toast message="Hi" duration={1000} onDismiss={onDismiss} />
          </MotionProvider>,
        );
        vi.advanceTimersByTime(900);
        // React renders the state the timer set on its own schedule (frames are not faked).
        await expect
          .poll(() => getComputedStyle(screen.getByTestId('toast').element()).animationName)
          .toBe(reduce ? 'none' : 'sink-out');
        expect(onDismiss).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('a toast starts fading a whole --dur-base before it goes, so the fade ends on screen', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const screen = await render(
        <MotionProvider reduceMotion={false}>
          <Toast message="Hi" duration={1000} onDismiss={() => {}} />
        </MotionProvider>,
      );
      vi.advanceTimersByTime(1000 - 180);
      // Two frames for React to render the timer's state. Not expect.poll: it would advance the
      // fake timers itself and hide a fade that starts late.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const toast = () => getComputedStyle(screen.getByTestId('toast').element());
      expect(toast().animationName).toBe('sink-out');
      expect(toast().animationDuration).toBe('0.18s');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MotionProvider', () => {
  it('keeps its children mounted when the setting flips, so focus and state survive', async () => {
    const screen = await render(
      <MotionProvider reduceMotion={false}>
        <input aria-label="kept" />
      </MotionProvider>,
    );
    const before = screen.getByRole('textbox').element();
    await screen.rerender(
      <MotionProvider reduceMotion>
        <input aria-label="kept" />
      </MotionProvider>,
    );
    expect(screen.getByRole('textbox').element()).toBe(before);
    expect(before.closest('[data-motion-root="reduced"]')).not.toBeNull();
  });
});
