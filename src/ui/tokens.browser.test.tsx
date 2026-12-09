import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { degreeColor } from './degreeColor';

// Resolves a CSS color (token reference or utility) to the rgb() string the browser computes.
const computed = (style: Partial<CSSStyleDeclaration>, prop: 'color' | 'backgroundColor') => {
  const probe = document.createElement('div');
  Object.assign(probe.style, style);
  document.body.append(probe);
  const value = getComputedStyle(probe)[prop];
  probe.remove();
  return value;
};

it.each([
  ['bg-bg', '--bg'],
  ['bg-surface', '--surface'],
  ['bg-surface-2', '--surface-2'],
  ['bg-border', '--border'],
  ['bg-text', '--text'],
  ['bg-gold', '--gold'],
  ['bg-success', '--success'],
  ['bg-success-bg', '--success-bg'],
  ['bg-error', '--error'],
  ['bg-streak', '--streak'],
  ['bg-wood', '--wood'],
  ['bg-fret', '--fret'],
  ['bg-string', '--string'],
  ['bg-inlay', '--inlay'],
  ['bg-degree-root', '--degree-root'],
  ['bg-degree-blue', '--degree-blue'],
])('Tailwind %s uses the %s token', async (className, token) => {
  const screen = await render(<div data-testid="probe" className={className} />);
  const expected = computed({ backgroundColor: `var(${token})` }, 'backgroundColor');
  expect(expected).toMatch(/^rgb/);
  expect(expected).not.toBe('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(screen.getByTestId('probe').element()).backgroundColor).toBe(expected);
});

it.each([
  ['text-text', '--text'],
  ['text-muted', '--text-muted'],
  ['text-on-primary', '--on-primary'],
  ['text-gold-text', '--gold-text'],
])('Tailwind %s uses the %s token', async (className, token) => {
  const screen = await render(<p data-testid="probe" className={className} />);
  expect(getComputedStyle(screen.getByTestId('probe').element()).color).toBe(
    computed({ color: `var(${token})` }, 'color'),
  );
});

it('degreeColor values resolve to real colors', () => {
  const root = computed({ color: degreeColor('1') }, 'color');
  const third = computed({ color: degreeColor('b3') }, 'color');
  expect(root).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  expect(third).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  expect(root).not.toBe(third);
});

// Section 7: Libre Caslon Text for titles, Instrument Sans for everything else, self-hosted.
it('titles use Libre Caslon Text and body text uses Instrument Sans, both loaded', async () => {
  const screen = await render(
    <div>
      <h1 className="font-display">Map the low strings</h1>
      <p>Find any root without counting.</p>
    </div>,
  );
  expect(getComputedStyle(screen.getByRole('heading').element()).fontFamily).toMatch(
    /^"Libre Caslon Text"/,
  );
  expect(getComputedStyle(screen.getByText(/Find any root/).element()).fontFamily).toMatch(
    /^"Instrument Sans/,
  );
  await document.fonts.ready;
  expect(document.fonts.check('700 28px "Libre Caslon Text"')).toBe(true);
  expect(document.fonts.check('16px "Instrument Sans Variable"')).toBe(true);
  const loaded = [...document.fonts]
    .filter((face) => face.status === 'loaded')
    .map((f) => f.family);
  expect(loaded.some((family) => family.includes('Libre Caslon Text'))).toBe(true);
  expect(loaded.some((family) => family.includes('Instrument Sans'))).toBe(true);
});

// F16.1: the heading rule is a base style, so a utility on the heading still wins.
it('lets font-sans win on a heading', async () => {
  const screen = await render(<h3 className="font-sans">Accuracy</h3>);
  expect(getComputedStyle(screen.getByRole('heading').element()).fontFamily).toMatch(
    /^"?Instrument Sans/,
  );
});

it.each([
  ['--dur-fast', '120ms'],
  ['--dur-base', '180ms'],
  ['--dur-slow', '250ms'],
])('defines the motion token %s as %s', (name, value) => {
  expect(getComputedStyle(document.documentElement).getPropertyValue(name).trim()).toBe(value);
});
