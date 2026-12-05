import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, renderHook } from 'vitest-browser-react';
import '../index.css';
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
    expect(getComputedStyle(fill).transitionDuration).toMatch(/^0\.2s|^200ms/);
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
