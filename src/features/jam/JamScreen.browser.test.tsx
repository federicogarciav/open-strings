import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../index.css';
import {
  LocalStorageAdapter,
  configureStorage,
  hydrateStores,
  resetStores,
  useJamStore,
} from '../../storage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { formatNote } from '../../theory';
import { countTapTargets, smallTapTargets } from '../../ui/testing/tapTargets';
import { JamScreen } from './JamScreen';

// Audio is mocked at our own AudioEngine interface (docs/PLAN.md section 10).
const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../../audio', () => ({ useAudio: () => engine }));

beforeEach(async () => {
  await page.viewport(844, 390);
  configureStorage(new LocalStorageAdapter(new MemoryStorage()));
  resetStores();
  await hydrateStores();
  await useJamStore.getState().update({ root: 'A', scale: 'naturalMinor', tuning: 'standard' });
  engine.playNote.mockClear();
  engine.playNotes.mockClear();
});

const markers = (root: ParentNode) => [...root.querySelectorAll<SVGElement>('[data-marker]')];
const variants = (root: ParentNode) => {
  const by: Record<string, Set<string>> = {};
  for (const m of markers(root)) {
    (by[m.getAttribute('data-variant')!] ??= new Set()).add(m.getAttribute('data-degree')!);
  }
  return by;
};

describe('chord strip', () => {
  it('lists the diatonic triads of the key', async () => {
    const screen = await render(<JamScreen />);
    const strip = screen.getByRole('group', { name: 'Chords' });
    await expect.element(strip).toBeVisible();
    const names = [...strip.element().querySelectorAll('button')].map((b) => b.textContent);
    expect(names).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
  });

  it('a chord tap highlights its tones and dims the rest; a second tap clears it', async () => {
    const screen = await render(<JamScreen />);
    await expect.poll(() => markers(screen.container).length).toBeGreaterThan(0);
    expect(variants(screen.container)).toEqual({
      filled: new Set(['1', '2', 'b3', '4', '5', 'b6', 'b7']),
    });

    const dm = screen.getByRole('button', { name: 'Dm' });
    await dm.click();
    await expect.element(dm).toHaveAttribute('aria-pressed', 'true');
    // Dm in A minor is D F A: degrees 4, b6 and 1.
    expect(variants(screen.container)).toEqual({
      filled: new Set(['4', 'b6', '1']),
      ghost: new Set(['2', 'b3', '5', 'b7']),
    });

    await dm.click();
    await expect.element(dm).toHaveAttribute('aria-pressed', 'false');
    expect(variants(screen.container).ghost).toBeUndefined();
  });

  it('a long press strums the chord low to high and does not select it', async () => {
    const screen = await render(<JamScreen />);
    const c = screen.getByRole('button', { name: 'C' });
    await expect.element(c).toBeVisible();
    c.element().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    c.element().dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    (c.element() as HTMLElement).click();

    expect(engine.playNotes).toHaveBeenCalledTimes(1);
    const [notes, mode] = engine.playNotes.mock.lastCall!;
    expect(mode).toBe('arp');
    // C major, E shape on string 6 at fret 8: C3 G3 C4 E4 G4 C5.
    expect(notes.map(formatNote)).toEqual(['C3', 'G3', 'C4', 'E4', 'G4', 'C5']);
    await expect.element(c).toHaveAttribute('aria-pressed', 'false');
  });

  it('a strum waits for a slow first load, so it is never dropped', async () => {
    let loaded!: () => void;
    engine.init.mockImplementationOnce(() => new Promise<void>((resolve) => (loaded = resolve)));
    const screen = await render(<JamScreen />);
    const c = screen.getByRole('button', { name: 'C' });
    await expect.element(c).toBeVisible();
    c.element().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    c.element().dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    expect(engine.playNotes).not.toHaveBeenCalled();
    loaded();
    await expect.poll(() => engine.playNotes.mock.calls.length).toBe(1);
  });

  it('a short tap picks the chord and does not strum, even after the long-press time', async () => {
    const screen = await render(<JamScreen />);
    const g = screen.getByRole('button', { name: 'G' });
    await g.click();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(engine.playNotes).not.toHaveBeenCalled();
    await expect.element(g).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([
    // As a browser sends them: pointercancel bubbles; React builds pointerleave from pointerout.
    ['pointercancel', new PointerEvent('pointercancel', { bubbles: true })],
    [
      'pointerleave',
      new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
    ],
  ])('a press that ends in %s (a swipe along the strip) does not strum', async (_, end) => {
    const screen = await render(<JamScreen />);
    const c = screen.getByRole('button', { name: 'C' });
    await expect.element(c).toBeVisible();
    c.element().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    c.element().dispatchEvent(end);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(engine.playNotes).not.toHaveBeenCalled();
  });

  it('the context menu a touch long press raises does not strum a second time', async () => {
    const screen = await render(<JamScreen />);
    const c = screen.getByRole('button', { name: 'C' });
    await expect.element(c).toBeVisible();
    c.element().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    c.element().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(engine.playNotes).toHaveBeenCalledTimes(1);
  });

  it('a pentatonic shows the chord tones it lacks: C in E minor pent lights its C', async () => {
    await useJamStore.getState().update({ root: 'E', scale: 'minorPent' });
    const screen = await render(<JamScreen />);
    await expect.poll(() => markers(screen.container).length).toBeGreaterThan(0);
    expect(variants(screen.container).filled?.has('b6')).toBeFalsy();
    await screen.getByRole('button', { name: 'C', exact: true }).click();
    expect(variants(screen.container)).toEqual({
      filled: new Set(['1', 'b3', 'b6']),
      ghost: new Set(['4', '5', 'b7']),
    });
  });

  it('respells a flat root that would need double flats: Db minor shows as C# minor', async () => {
    await useJamStore.getState().update({ root: 'Db', scale: 'naturalMinor' });
    const screen = await render(<JamScreen />);
    await expect.element(screen.getByText('C# natural minor', { exact: false })).toBeVisible();
    const strip = screen.getByRole('group', { name: 'Chords' }).element();
    const names = [...strip.querySelectorAll('button')].map((b) => b.textContent);
    expect(names).toEqual(['C#m', 'D#dim', 'E', 'F#m', 'G#m', 'A', 'B']);
  });

  it('the context-menu key strums too, for keyboards', async () => {
    const screen = await render(<JamScreen />);
    const em = screen.getByRole('button', { name: 'Em' });
    await expect.element(em).toBeVisible();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    em.element().dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    // The strum waits for init to resolve (a microtask with the mock).
    await expect.poll(() => engine.playNotes.mock.calls.length).toBe(1);
  });
});

describe('scale map', () => {
  it('shows only scale notes, with the root as degree 1, and taps play the note', async () => {
    const screen = await render(<JamScreen />);
    await expect.poll(() => markers(screen.container).length).toBeGreaterThan(0);
    // A natural minor has no F# or C#: string 1 fret 2 (F#4) and fret 9 (C#5) stay empty.
    const at = (s: number, f: number) =>
      screen.container.querySelector(`[data-marker][data-string-pos="${s}"][data-fret-pos="${f}"]`);
    expect(at(1, 2)).toBeNull();
    expect(at(1, 9)).toBeNull();
    expect(at(1, 5)?.getAttribute('data-degree')).toBe('1');
    await screen.getByRole('button', { name: 'String 1, fret 5' }).click();
    expect(formatNote(engine.playNote.mock.lastCall![0])).toBe('A4');
  });
});

describe('controls sheet', () => {
  it('a preset sets the root, scale and tuning, and it is saved', async () => {
    const screen = await render(<JamScreen />);
    await screen.getByRole('button', { name: 'Controls' }).click();
    const sheet = screen.getByRole('dialog', { name: 'Jam controls' });
    await sheet.getByRole('button', { name: 'D Phrygian (drop D)' }).click();
    expect(useJamStore.getState().jam).toMatchObject({
      root: 'D',
      scale: 'phrygian',
      tuning: 'dropD',
      position: 'all',
    });
    await expect.element(screen.getByTestId('fretboard')).toHaveAttribute('data-tuning', 'dropD');
  });

  it('changes root, scale, position and labels', async () => {
    const screen = await render(<JamScreen />);
    await screen.getByRole('button', { name: 'Controls' }).click();
    const sheet = screen.getByRole('dialog', { name: 'Jam controls' });
    await sheet
      .getByRole('group', { name: 'Root' })
      .getByRole('button', { name: 'E', exact: true })
      .click();
    await sheet
      .getByRole('group', { name: 'Scale' })
      .getByRole('button', { name: 'minor pentatonic' })
      .click();
    await sheet
      .getByRole('group', { name: 'Position' })
      .getByRole('button', { name: 'Box 1' })
      .click();
    await sheet
      .getByRole('group', { name: 'Labels' })
      .getByRole('button', { name: 'Note names' })
      .click();
    expect(useJamStore.getState().jam).toMatchObject({
      root: 'E',
      scale: 'minorPent',
      position: 'box1',
      labels: 'names',
    });
  });

  it('a scale change drops a position the new scale does not have', async () => {
    await useJamStore.getState().update({ scale: 'minorPent', position: 'box3' });
    const screen = await render(<JamScreen />);
    await screen.getByRole('button', { name: 'Controls' }).click();
    const sheet = screen.getByRole('dialog', { name: 'Jam controls' });
    await sheet
      .getByRole('group', { name: 'Scale' })
      .getByRole('button', { name: 'Dorian' })
      .click();
    expect(useJamStore.getState().jam.position).toBe('all');
  });
});

it('every control is at least 44 px', async () => {
  const screen = await render(<JamScreen />);
  await expect.poll(() => markers(screen.container).length).toBeGreaterThan(0);
  expect(countTapTargets(screen.container)).toBeGreaterThan(0);
  expect(smallTapTargets(screen.container)).toEqual([]);
});
