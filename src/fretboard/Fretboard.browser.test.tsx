import { Profiler } from 'react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../index.css';
import { TUNINGS, openNote, pentatonicBox, type FretPos } from '../theory';
import { MotionProvider } from '../ui';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { Fretboard, type FretMarker, type FretboardProps } from './Fretboard';

afterEach(async () => {
  await page.viewport(390, 844);
});

const all = (root: ParentNode, selector: string) => [
  ...root.querySelectorAll<SVGElement>(selector),
];
const box = (el: Element) => el.getBoundingClientRect();
const attr = (el: Element, name: string) => Number(el.getAttribute(name));

// The centre and four corners of a cell, 3 px in from its edges, in the board's own coordinates.
function cellPoints(board: Element, cell: Element) {
  const b = box(board);
  const c = box(cell);
  const inset = 3;
  return [
    { x: c.left + c.width / 2, y: c.top + c.height / 2 },
    { x: c.left + inset, y: c.top + inset },
    { x: c.right - inset, y: c.top + inset },
    { x: c.left + inset, y: c.bottom - inset },
    { x: c.right - inset, y: c.bottom - inset },
  ].map(({ x, y }) => ({ x: x - b.left, y: y - b.top }));
}

describe('static render', () => {
  it('draws one line per string, high e on top and low E at the bottom', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} />);
    const strings = all(screen.container, '[data-string]');
    expect(strings.map((s) => s.getAttribute('data-string'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    const ys = strings.map((s) => box(s).top);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThan(ys[i - 1]!);
  });

  it('draws strings thicker from high e to low E', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} />);
    const widths = all(screen.container, '[data-string]').map((s) => attr(s, 'stroke-width'));
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThan(widths[i - 1]!);
  });

  it.each([
    [[0, 12] as const, 13],
    [[5, 8] as const, 4],
    [[0, 24] as const, 25],
  ])('has one column per fret for fretRange %j', async (range, columns) => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={range} />);
    const cols = all(screen.container, '[data-fret-column]').map((c) =>
      attr(c, 'data-fret-column'),
    );
    expect(cols).toHaveLength(columns);
    expect(cols[0]).toBe(range[0]);
    expect(cols.at(-1)).toBe(range[1]);
  });

  it('draws the nut left of fret 1 and a wire after every fret', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} />);
    const nut = screen.container.querySelector('[data-nut]')!;
    expect(nut).not.toBeNull();
    const fret1 = screen.container.querySelector('[data-fret-column="1"]')!;
    expect(box(nut).left).toBeLessThanOrEqual(box(fret1).left + 1);
    const wires = all(screen.container, '[data-fret-wire]').map((w) => attr(w, 'data-fret-wire'));
    expect(wires).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('has no nut when the range starts up the neck, but a wire on each side of every fret', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[5, 8]} />);
    expect(screen.container.querySelector('[data-nut]')).toBeNull();
    const wires = all(screen.container, '[data-fret-wire]').map((w) => attr(w, 'data-fret-wire'));
    expect(wires).toEqual([4, 5, 6, 7, 8]);
  });

  it('puts inlays on 3, 5, 7, 9, a double on 12, and up to 24', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} />);
    const inlays = all(screen.container, '[data-inlay]').map((i) => attr(i, 'data-inlay'));
    expect(inlays).toEqual([3, 5, 7, 9, 12, 12, 15, 17, 19, 21, 24, 24]);
  });

  it('numbers every fret under the neck', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} />);
    const numbers = all(screen.container, '[data-fret-number]');
    expect(numbers.map((n) => n.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      '11',
      '12',
    ]);
    const neckBottom = box(screen.container.querySelector('[data-string="6"]')!).bottom;
    for (const n of numbers) expect(box(n).top).toBeGreaterThan(neckBottom);
  });

  it.each([
    ['standard', ['E', 'B', 'G', 'D', 'A', 'E']],
    ['dropD', ['E', 'B', 'G', 'D', 'A', 'D']],
    ['facgce', ['E', 'C', 'G', 'C', 'A', 'F']],
  ] as const)('labels the open strings from the %s tuning, top to bottom', async (id, names) => {
    const screen = await render(<Fretboard tuning={TUNINGS[id]} fretRange={[0, 5]} />);
    const labels = all(screen.container, '[data-open-label]');
    expect(labels.map((l) => l.textContent)).toEqual(names);
    // Each label sits level with its own string.
    for (const label of labels) {
      const string = screen.container.querySelector(
        `[data-string="${label.getAttribute('data-open-label')}"]`,
      )!;
      const mid = (r: DOMRect) => r.top + r.height / 2;
      expect(Math.abs(mid(box(label)) - mid(box(string)))).toBeLessThan(3);
    }
  });

  it('can leave the open-string names out, keeping their place', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} openNames={false} />,
    );
    const labels = all(screen.container, '[data-open-label]');
    expect(labels).toHaveLength(6);
    expect(labels.map((l) => l.textContent)).toEqual(['', '', '', '', '', '']);
  });

  it('names its tuning in a data attribute', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.dropD} fretRange={[0, 5]} />);
    await expect.element(screen.getByTestId('fretboard')).toHaveAttribute('data-tuning', 'dropD');
  });

  it('changes the open labels when the tuning changes', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} />);
    const lowest = () => screen.container.querySelector('[data-open-label="6"]')!.textContent;
    expect(lowest()).toBe(openNote(TUNINGS.standard, 6).pc);
    await screen.rerender(<Fretboard tuning={TUNINGS.dropD} fretRange={[0, 5]} />);
    expect(lowest()).toBe('D');
  });

  it('draws frets slightly narrower up the neck and never under 44 px', async () => {
    await page.viewport(844, 390);
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} />);
    const widths = all(screen.container, '[data-fret-column]').map((c) => box(c).width);
    for (const w of widths) expect(w).toBeGreaterThanOrEqual(44);
    const fretted = widths.slice(1);
    for (let i = 1; i < fretted.length; i++)
      expect(fretted[i]).toBeLessThanOrEqual(fretted[i - 1]!);
    expect(fretted.at(-1)!).toBeLessThan(fretted[0]!);
  });

  it('spaces strings at least 44 px apart', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} />);
    const ys = all(screen.container, '[data-string]').map((s) => box(s).top + box(s).height / 2);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(44);
  });

  it('has an accessible name that says the tuning and range', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.facgce} fretRange={[0, 5]} />);
    await expect
      .element(screen.getByRole('group', { name: /FACGCE.*frets 0 to 5/ }))
      .toBeInTheDocument();
  });
});

const A_MINOR_BOX_1: FretMarker[] = pentatonicBox('A', 'minorPent', 1, TUNINGS.standard).map(
  (n) => ({ string: n.string, fret: n.fret, degree: n.label, name: n.note.pc }),
);

describe('markers', () => {
  it('draws the root as a rounded square and every other degree as a circle', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[3, 9]} markers={A_MINOR_BOX_1} />,
    );
    const markers = all(screen.container, '[data-marker]');
    expect(markers).toHaveLength(A_MINOR_BOX_1.length);
    for (const marker of markers) {
      const isRoot = marker.getAttribute('data-degree') === '1';
      const shape = marker.querySelector('[data-marker-shape]')!;
      if (isRoot) {
        expect(shape.tagName).toBe('rect');
        expect(attr(shape, 'rx')).toBeGreaterThan(0);
        // Square-ish: the corner radius is well under half the side, so it never reads as a circle.
        expect(attr(shape, 'rx')).toBeLessThan(attr(shape, 'width') / 3);
      } else {
        expect(shape.tagName).toBe('circle');
      }
    }
    expect(markers.filter((m) => m.getAttribute('data-degree') === '1')).toHaveLength(3);
  });

  it('fills each marker with its degree color and rings it in ivory', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[3, 9]} markers={A_MINOR_BOX_1} />,
    );
    const probe = document.createElement('div');
    document.body.append(probe);
    const resolve = (color: string) => {
      probe.style.color = color;
      return getComputedStyle(probe).color;
    };
    const expected: Record<string, string> = {
      '1': resolve('var(--degree-root)'),
      b3: resolve('var(--degree-third)'),
      '4': resolve('var(--degree-other)'),
      '5': resolve('var(--degree-fifth)'),
      b7: resolve('var(--degree-seventh)'),
    };
    for (const marker of all(screen.container, '[data-marker]')) {
      const shape = marker.querySelector('[data-marker-shape]')!;
      const style = getComputedStyle(shape);
      expect(style.fill).toBe(expected[marker.getAttribute('data-degree')!]);
      expect(style.stroke).toBe(resolve('var(--on-primary)'));
      expect(style.strokeWidth).toBe('2px');
    }
    probe.remove();
  });

  it('centres each marker on its string, inside its fret cell', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[3, 9]} markers={A_MINOR_BOX_1} />,
    );
    for (const marker of all(screen.container, '[data-marker]')) {
      const string = screen.container.querySelector(
        `[data-string="${marker.getAttribute('data-string-pos')}"]`,
      )!;
      const column = screen.container.querySelector(
        `[data-fret-column="${marker.getAttribute('data-fret-pos')}"]`,
      )!;
      const m = box(marker.querySelector('[data-marker-shape]')!);
      const midY = (r: DOMRect) => r.top + r.height / 2;
      expect(Math.abs(midY(m) - midY(box(string)))).toBeLessThan(1);
      expect(m.left).toBeGreaterThanOrEqual(box(column).left);
      expect(m.right).toBeLessThanOrEqual(box(column).right);
    }
  });

  it.each([
    ['degrees', ['1', 'b3', '4', '5', 'b7']],
    ['names', ['A', 'C', 'D', 'E', 'G']],
  ] as const)('labels markers by %s when the setting says so', async (labels, texts) => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[3, 9]}
        markers={A_MINOR_BOX_1}
        labels={labels}
      />,
    );
    const shown = all(screen.container, '[data-marker] text').map((t) => t.textContent);
    expect(shown).toHaveLength(A_MINOR_BOX_1.length);
    expect(new Set(shown)).toEqual(new Set(texts));
  });

  it('shows no labels when the setting is none', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[3, 9]}
        markers={A_MINOR_BOX_1}
        labels="none"
      />,
    );
    expect(all(screen.container, '[data-marker]')).toHaveLength(A_MINOR_BOX_1.length);
    expect(all(screen.container, '[data-marker] text')).toHaveLength(0);
  });

  it('names a marker with the tuning when it has no spelling of its own', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.facgce}
        fretRange={[0, 5]}
        markers={[{ string: 6, fret: 0 }]}
        labels="names"
      />,
    );
    expect(screen.container.querySelector('[data-marker] text')!.textContent).toBe('F');
  });

  it('lets an explicit label win over the setting', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 5]}
        markers={[{ string: 3, fret: 2, degree: '5', label: '?' }]}
        labels="names"
      />,
    );
    expect(screen.container.querySelector('[data-marker] text')!.textContent).toBe('?');
  });

  it('draws filled, ghost and outline variants differently', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 5]}
        markers={[
          { string: 1, fret: 1, degree: '5', variant: 'filled' },
          { string: 2, fret: 1, degree: '5', variant: 'ghost' },
          { string: 3, fret: 1, degree: '5', variant: 'outline' },
        ]}
        labels="degrees"
      />,
    );
    const [filled, ghost, outline] = all(screen.container, '[data-marker]').map((m) => ({
      variant: m.getAttribute('data-variant'),
      opacity: Number(getComputedStyle(m.querySelector('[data-marker-shape]')!).opacity),
      shape: getComputedStyle(m.querySelector('[data-marker-shape]')!),
      group: Number(getComputedStyle(m).opacity),
    }));
    expect(filled!.variant).toBe('filled');
    expect(filled!.opacity).toBe(1);
    expect(ghost!.variant).toBe('ghost');
    expect(ghost!.opacity).toBeLessThan(1);
    // The faded shape keeps a readable label: nothing above the shape is faded.
    expect(ghost!.group).toBe(1);
    expect(outline!.variant).toBe('outline');
    // Outline: no fill, the degree color moves to a thick ring.
    // The wood shows inside the ring, so the string stops at the ring and the label sits on a
    // solid background.
    const probe = document.createElement('div');
    probe.style.color = 'var(--wood)';
    document.body.append(probe);
    expect(outline!.shape.fill).toBe(getComputedStyle(probe).color);
    probe.remove();
    expect(outline!.shape.stroke).toBe(filled!.shape.fill);
    expect(parseFloat(outline!.shape.strokeWidth)).toBeGreaterThan(2);
  });

  it('pulses a marker that asks for it, unless motion is reduced', async () => {
    const markers: FretMarker[] = [
      { string: 1, fret: 1, degree: '1', pulse: true },
      { string: 2, fret: 1, degree: '5' },
    ];
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} markers={markers} />,
    );
    const [pulsing, still] = all(screen.container, '[data-marker]');
    expect(getComputedStyle(pulsing!).animationName).toBe('pulse-once');
    expect(getComputedStyle(still!).animationName).toBe('none');

    await screen.rerender(
      <MotionProvider reduceMotion>
        <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} markers={markers} />
      </MotionProvider>,
    );
    const [reduced] = all(screen.container, '[data-marker]');
    expect(reduced!.getAttribute('data-motion')).toBe('reduced');
    expect(getComputedStyle(reduced!).animationName).toBe('none');
  });

  it('gives each marker an accessible description', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[3, 9]}
        markers={[{ string: 6, fret: 5, degree: '1', name: 'A' }]}
      />,
    );
    await expect
      .element(screen.getByRole('img', { name: 'A, degree 1, string 6, fret 5' }))
      .toBeInTheDocument();
  });

  it('keeps the note out of the description when markers show no labels', async () => {
    // A board with no labels hides the names on purpose ("which note is this?"): a screen reader
    // must not hear what the screen leaves out.
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[3, 9]}
        labels="none"
        markers={[
          { string: 6, fret: 5, degree: '1' },
          { string: 5, fret: 7 },
        ]}
      />,
    );
    await expect
      .element(screen.getByRole('img', { name: 'degree 1, string 6, fret 5', exact: true }))
      .toBeInTheDocument();
    await expect
      .element(screen.getByRole('img', { name: 'string 5, fret 7', exact: true }))
      .toBeInTheDocument();
  });

  it('leaves the tuning out of the board name when the open-string names are hidden', async () => {
    // "Standard (E A D G B E)" and "FACGCE" both spell out the open strings.
    const screen = await render(
      <Fretboard tuning={TUNINGS.facgce} fretRange={[0, 5]} openNames={false} label="Board" />,
    );
    await expect
      .element(screen.getByRole('group', { name: 'Board, frets 0 to 5', exact: true }))
      .toBeInTheDocument();
  });
});

describe('interaction', () => {
  it.each([
    { string: 1, fret: 0 },
    { string: 1, fret: 5 },
    { string: 3, fret: 2 },
    { string: 4, fret: 3 },
    { string: 6, fret: 0 },
    { string: 6, fret: 5 },
  ])('returns string $string fret $fret for a tap anywhere in its cell', async (pos) => {
    const onTap = vi.fn<(p: FretPos) => void>();
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 5]}
        markers={[{ ...pos, degree: '1' }]}
        onTap={onTap}
      />,
    );
    const board = screen.getByTestId('fretboard-svg');
    const cell = screen.getByRole('button', { name: `String ${pos.string}, fret ${pos.fret}` });
    // Real pointer input at each point: the browser's own hit-testing picks the target, even
    // where a marker sits on top of the cell.
    for (const position of cellPoints(board.element(), cell.element())) {
      await board.click({ position });
    }
    expect(onTap.mock.calls.map(([p]) => p)).toEqual(Array(5).fill(pos));
  });

  it('makes every cell at least 44 by 44 px', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} onTap={() => {}} />,
    );
    expect(countTapTargets(screen.container)).toBeGreaterThan(0);
    expect(smallTapTargets(screen.container)).toEqual([]);
    expect(screen.container.querySelectorAll('[role="button"]')).toHaveLength(36);
  });

  it('shows a pressed state while a pointer is down on a cell', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} onTap={() => {}} />,
    );
    const cell = screen.getByRole('button', { name: 'String 2, fret 3' }).element();
    const pressed = () => screen.container.querySelector('[data-pressed]');
    expect(pressed()).toBeNull();
    cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    await expect.poll(() => pressed()?.getAttribute('data-pressed')).toBe('2:3');
    cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    await expect.poll(() => pressed()).toBeNull();
    cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    await expect.poll(() => pressed()).not.toBeNull();
    // A swipe that turns into a scroll cancels the press.
    cell.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }));
    await expect.poll(() => pressed()).toBeNull();
  });

  it('can be played from the keyboard', async () => {
    const onTap = vi.fn<(p: FretPos) => void>();
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} onTap={onTap} />,
    );
    await userEvent.tab();
    expect(document.activeElement!.getAttribute('aria-label')).toBe('String 1, fret 0');
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}');
    expect(document.activeElement!.getAttribute('aria-label')).toBe('String 2, fret 2');
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ }');
    expect(onTap.mock.calls.map(([p]) => p)).toEqual([
      { string: 2, fret: 2 },
      { string: 1, fret: 0 },
    ]);
    // Only one cell is in the tab order: the next Tab leaves the board.
    expect(
      [...screen.container.querySelectorAll('[role="button"]')].filter(
        (c) => c.getAttribute('tabindex') === '0',
      ),
    ).toHaveLength(1);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(document.activeElement!.getAttribute('aria-label')).toBe('String 6, fret 0');
    await userEvent.keyboard('{End}');
    expect(document.activeElement!.getAttribute('aria-label')).toBe('String 6, fret 5');
    await userEvent.keyboard('{Home}');
    expect(document.activeElement!.getAttribute('aria-label')).toBe('String 6, fret 0');
  });

  it('toggles cells in multi-select mode and reports the whole selection', async () => {
    const onSelectionChange = vi.fn<(p: FretPos[]) => void>();
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 5]}
        multiSelect
        onSelectionChange={onSelectionChange}
      />,
    );
    const a = screen.getByRole('button', { name: 'String 5, fret 3' });
    const b = screen.getByRole('button', { name: 'String 2, fret 1' });
    await expect.element(a).toHaveAttribute('aria-pressed', 'false');
    await a.click();
    await b.click();
    await expect.element(a).toHaveAttribute('aria-pressed', 'true');
    await expect.element(b).toHaveAttribute('aria-pressed', 'true');
    expect(onSelectionChange).toHaveBeenLastCalledWith([
      { string: 5, fret: 3 },
      { string: 2, fret: 1 },
    ]);
    expect(screen.container.querySelectorAll('[data-selected]')).toHaveLength(2);
    await a.click();
    await expect.element(a).toHaveAttribute('aria-pressed', 'false');
    expect(onSelectionChange).toHaveBeenLastCalledWith([{ string: 2, fret: 1 }]);
  });

  it('still reports single taps in multi-select mode', async () => {
    const onTap = vi.fn<(p: FretPos) => void>();
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} multiSelect onTap={onTap} />,
    );
    await screen.getByRole('button', { name: 'String 4, fret 4' }).click();
    expect(onTap).toHaveBeenCalledWith({ string: 4, fret: 4 });
  });

  it('has no buttons when it is not interactive', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} />);
    expect(screen.container.querySelectorAll('[role="button"]')).toHaveLength(0);
  });

  it('can be shown read-only even with a tap handler', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 5]}
        onTap={() => {}}
        interactive={false}
      />,
    );
    expect(screen.container.querySelectorAll('[role="button"]')).toHaveLength(0);
  });
});

describe('windowing', () => {
  const scroller = (root: ParentNode) =>
    root.querySelector<HTMLElement>('[data-testid="fretboard-scroll"]')!;

  // A column counts as in view when it is fully inside the scroll container's box.
  function inView(root: ParentNode, fret: number) {
    const view = box(scroller(root));
    const col = box(root.querySelector(`[data-fret-column="${fret}"]`)!);
    return col.left >= view.left - 0.5 && col.right <= view.right + 0.5;
  }

  it('shows a 5 to 7 fret window around the highlight range in portrait', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} highlightRange={[9, 10]} />,
    );
    await expect.poll(() => inView(screen.container, 9) && inView(screen.container, 10)).toBe(true);
    const shown = Array.from({ length: 25 }, (_, f) => f).filter((f) =>
      inView(screen.container, f),
    );
    expect(shown.length).toBeGreaterThanOrEqual(5);
    expect(shown.length).toBeLessThanOrEqual(7);
  });

  it('pans with a horizontal scroll and the mini-map follows', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} />);
    const minimap = screen.getByRole('img', { name: /^Frets 0 to \d+ of 0 to 24 in view$/ });
    await expect.element(minimap).toBeInTheDocument();
    const el = scroller(screen.container);
    // A real horizontal wheel: the player's own pan.
    await userEvent.wheel(el, { delta: { x: el.scrollWidth } });
    await expect
      .element(screen.getByRole('img', { name: /^Frets \d+ to 24 of 0 to 24 in view$/ }))
      .toBeInTheDocument();
    const thumb = screen.container.querySelector<HTMLElement>('[data-minimap-thumb]')!;
    const track = thumb.parentElement!;
    expect(box(thumb).right).toBeCloseTo(box(track).right, 0);
  });

  it('perf: a pan moves the mini-map without re-rendering the board every frame (F16.4)', async () => {
    let renders = 0;
    const screen = await render(
      <Profiler id="board" onRender={() => renders++}>
        <Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} />
      </Profiler>,
    );
    const el = scroller(screen.container);
    const thumb = screen.container.querySelector<HTMLElement>('[data-minimap-thumb]')!;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    await frame();
    renders = 0;
    // A loaded test machine can space frames past the settle time; a real pan at 60 Hz cannot.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    onTestFinished(() => void vi.useRealTimers());
    for (let i = 0; i < 20; i++) {
      // The player's own pan, a frame at a time.
      el.dispatchEvent(new WheelEvent('wheel', { deltaX: 10 }));
      el.scrollLeft += 10;
      await frame();
    }
    expect(thumb.style.transform).not.toBe('');
    expect(renders).toBeLessThan(5);
    vi.advanceTimersByTime(200);
    vi.useRealTimers();
    // Once the pan stops, the board catches up (the mini-map's label says where it is).
    await expect
      .element(screen.getByRole('img', { name: /^Frets [1-9]\d* to \d+ of 0 to 24 in view$/ }))
      .toBeInTheDocument();
  });

  it('shows 0 to 12 with no scroll in landscape, and no mini-map', async () => {
    await page.viewport(844, 390);
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} />);
    const el = scroller(screen.container);
    await expect.poll(() => el.scrollWidth <= el.clientWidth).toBe(true);
    for (let f = 0; f <= 12; f++) expect(inView(screen.container, f)).toBe(true);
    expect(screen.container.querySelector('[data-minimap-thumb]')).toBeNull();
  });

  it('reaches fret 24 by scrolling in landscape', async () => {
    await page.viewport(844, 390);
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} />);
    const el = scroller(screen.container);
    await expect.poll(() => inView(screen.container, 12)).toBe(true);
    expect(inView(screen.container, 0)).toBe(true);
    expect(inView(screen.container, 24)).toBe(false);
    await userEvent.wheel(el, { delta: { x: el.scrollWidth } });
    await expect.poll(() => inView(screen.container, 24)).toBe(true);
  });

  it('keeps the same fret in view when the phone rotates', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} highlightRange={[16, 16]} />,
    );
    await expect.poll(() => inView(screen.container, 16)).toBe(true);
    await page.viewport(844, 390);
    await expect.poll(() => inView(screen.container, 16)).toBe(true);
    await page.viewport(390, 844);
    await expect.poll(() => inView(screen.container, 16)).toBe(true);
  });

  it('keeps a fret the player panned to in view when the phone rotates', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} />);
    const el = scroller(screen.container);
    const col = screen.container.querySelector<SVGElement>('[data-fret-column="20"]')!;
    await userEvent.wheel(el, { delta: { x: Number(col.getAttribute('x')) - 20 } });
    await expect.poll(() => inView(screen.container, 20)).toBe(true);
    expect(inView(screen.container, 5)).toBe(false);
    await page.viewport(844, 390);
    await expect.poll(() => inView(screen.container, 20)).toBe(true);
  });

  it('puts the board back when the browser moves it on a quick rotation there and back', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} highlightRange={[16, 16]} />,
    );
    const el = scroller(screen.container);
    await expect.poll(() => inView(screen.container, 16)).toBe(true);
    // Wider for one layout only: the browser clamps the scroll before the board can re-lay out.
    await page.viewport(844, 390);
    expect(el.clientWidth).toBeGreaterThan(700);
    await page.viewport(390, 844);
    // Either the board is put back where it was or, if it saw the wider box, re-laid out around
    // fret 16. Before the fix the clamped position stuck, with frets 10 to 14 in view.
    await expect.poll(() => inView(screen.container, 16)).toBe(true);
  });

  it('can be scrolled with the keyboard when it is read-only and wider than the screen', async () => {
    const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 24]} />);
    await expect.poll(() => scroller(screen.container).getAttribute('tabindex')).toBe('0');
    await screen.rerender(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 3]} />);
    await expect.poll(() => scroller(screen.container).getAttribute('tabindex')).toBeNull();
  });
});

describe('when props change under a mounted board', () => {
  it('skips markers outside the fret range instead of crashing', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} markers={A_MINOR_BOX_1} />,
    );
    const inRange = A_MINOR_BOX_1.filter((m) => m.fret <= 5);
    expect(inRange.length).toBeGreaterThan(0);
    expect(inRange.length).toBeLessThan(A_MINOR_BOX_1.length);
    const drawn = all(screen.container, '[data-marker]').map(
      (m) => `${m.getAttribute('data-string-pos')}:${m.getAttribute('data-fret-pos')}`,
    );
    expect(drawn.sort()).toEqual(inRange.map((m) => `${m.string}:${m.fret}`).sort());
  });

  it('skips markers on a string the tuning does not have', async () => {
    const screen = await render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 5]}
        markers={[
          { string: 7, fret: 2, degree: '1' },
          { string: 0, fret: 2, degree: '1' },
          { string: 3, fret: 2, degree: '5' },
        ]}
      />,
    );
    expect(all(screen.container, '[data-marker]')).toHaveLength(1);
  });

  it('drops a selection the new range no longer holds', async () => {
    const onSelectionChange = vi.fn<(p: FretPos[]) => void>();
    const props = { tuning: TUNINGS.standard, multiSelect: true, onSelectionChange };
    await page.viewport(844, 390);
    const screen = await render(<Fretboard {...props} fretRange={[0, 12]} />);
    await screen.getByRole('button', { name: 'String 1, fret 10' }).click();
    expect(screen.container.querySelectorAll('[data-selected]')).toHaveLength(1);

    await screen.rerender(<Fretboard {...props} fretRange={[0, 5]} />);
    expect(screen.container.querySelectorAll('[data-selected]')).toHaveLength(0);
    expect(
      [...screen.container.querySelectorAll('[aria-pressed="true"]')].map((c) =>
        c.getAttribute('aria-label'),
      ),
    ).toEqual([]);
    // The next tap starts a fresh selection: the old fret 10 is not carried along.
    await screen.getByRole('button', { name: 'String 2, fret 3' }).click();
    expect(onSelectionChange).toHaveBeenLastCalledWith([{ string: 2, fret: 3 }]);
  });

  it('keeps one cell in the tab order after the range drops the focused cell', async () => {
    await page.viewport(844, 390);
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} onTap={() => {}} />,
    );
    await userEvent.tab();
    await userEvent.keyboard('{End}');
    expect(document.activeElement!.getAttribute('aria-label')).toBe('String 1, fret 12');

    await screen.rerender(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} onTap={() => {}} />,
    );
    const stops = [...screen.container.querySelectorAll('[role="button"]')].filter(
      (c) => c.getAttribute('tabindex') === '0',
    );
    expect(stops.map((c) => c.getAttribute('aria-label'))).toEqual(['String 1, fret 0']);
  });

  it('forgets a press on a cell the new range no longer holds', async () => {
    await page.viewport(844, 390);
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} onTap={() => {}} />,
    );
    screen
      .getByRole('button', { name: 'String 4, fret 11' })
      .element()
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    await expect.poll(() => screen.container.querySelector('[data-pressed]')).not.toBeNull();
    await screen.rerender(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} onTap={() => {}} />,
    );
    expect(screen.container.querySelector('[data-pressed]')).toBeNull();
  });
});

describe('selected cells', () => {
  it('mark a selection with an ivory border, so it reads at 3:1 on the wood and differs from a press', async () => {
    const screen = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} multiSelect />,
    );
    const cell = screen.getByRole('button', { name: 'String 3, fret 2' });
    await cell.click();
    const selected = screen.container.querySelector('[data-selected]')!;
    const probe = document.createElement('div');
    probe.style.color = 'var(--on-primary)';
    document.body.append(probe);
    // --on-primary on --wood is checked at 3:1 or better in tokens.test.ts.
    expect(getComputedStyle(selected).stroke).toBe(getComputedStyle(probe).color);
    expect(parseFloat(getComputedStyle(selected).strokeWidth)).toBeGreaterThanOrEqual(2);
    probe.remove();

    cell.element().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    const pressed = await expect
      .poll(() => screen.container.querySelector('[data-pressed]'))
      .not.toBeNull()
      .then(() => screen.container.querySelector('[data-pressed]')!);
    expect(getComputedStyle(pressed).stroke).not.toBe(getComputedStyle(selected).stroke);
  });
});

describe('vertical view', () => {
  const vertical = (props: Partial<FretboardProps> = {}) =>
    render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} orientation="vertical" {...props} />,
    );
  const stringEl = (root: ParentNode, string: number) =>
    root.querySelector(`[data-string="${string}"]`)!;
  /** Drawn like a chord chart: low E to the left of high e. */
  const drawnVertical = (root: ParentNode) =>
    root.querySelector('[data-string]') !== null &&
    box(stringEl(root, 6)).left < box(stringEl(root, 1)).left - 1;
  /** Text that reads left to right on screen, not turned on its side. */
  const upright = (el: SVGElement) => {
    const m = (el as SVGGraphicsElement).getScreenCTM()!;
    return Math.abs(m.a - 1) < 1e-6 && Math.abs(m.b) < 1e-6;
  };
  /** Drawn like tab: high e above low E. */
  const drawnHorizontal = (root: ParentNode) =>
    root.querySelector('[data-string]') !== null &&
    box(stringEl(root, 1)).top < box(stringEl(root, 6)).top - 1;

  it('puts the nut on top, the frets running down and low E on the left, like a chord chart', async () => {
    const screen = await vertical();
    const root = screen.container;
    await expect.poll(() => drawnVertical(root)).toBe(true);
    const xs = all(root, '[data-string]').map((s) => box(s).left);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThan(xs[i - 1]!);
    const tops = all(root, '[data-fret-column]').map((c) => box(c).top);
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1]!);
    const nut = root.querySelector('[data-nut]')!;
    expect(box(nut).width).toBeGreaterThan(box(nut).height);
    expect(box(nut).top).toBeLessThanOrEqual(
      box(root.querySelector('[data-fret-column="1"]')!).top + 1,
    );
  });

  it('draws the same strings, frets, inlays, wires, numbers, markers and cells as the horizontal board', async () => {
    const markers = pentatonicBox('A', 'minorPent', 1, TUNINGS.standard).map((n) => ({
      string: n.string,
      fret: n.fret,
      degree: n.label,
    }));
    const props = { markers, onTap: () => {} };
    const across = await render(
      <Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} {...props} />,
    );
    const down = await vertical(props);
    await expect.poll(() => drawnVertical(down.container)).toBe(true);
    const parts = (root: ParentNode) =>
      [
        ['[data-string]', 'data-string'],
        ['[data-fret-column]', 'data-fret-column'],
        ['[data-inlay]', 'data-inlay'],
        ['[data-fret-wire]', 'data-fret-wire'],
        ['[data-fret-number]', 'data-fret-number'],
        ['[data-cell]', 'data-cell'],
        ['[data-open-label]', 'data-open-label'],
      ].map(([selector, name]) =>
        all(root, selector!)
          .map((el) => el.getAttribute(name!))
          .sort(),
      );
    const markerSpots = (root: ParentNode) =>
      all(root, '[data-marker]')
        .map(
          (m) =>
            `${m.getAttribute('data-string-pos')}:${m.getAttribute('data-fret-pos')}:${m.getAttribute('data-degree')}`,
        )
        .sort();
    expect(parts(down.container)).toEqual(parts(across.container));
    expect(markerSpots(down.container)).toEqual(markerSpots(across.container));
    expect(markerSpots(down.container)).toHaveLength(markers.length);
  });

  it.each([
    { string: 1, fret: 0 },
    { string: 6, fret: 0 },
    { string: 3, fret: 5 },
    { string: 4, fret: 7 },
    { string: 1, fret: 12 },
    { string: 6, fret: 12 },
  ])('returns string $string fret $fret for a tap anywhere in its cell', async (pos) => {
    const onTap = vi.fn<(p: FretPos) => void>();
    const screen = await vertical({ markers: [{ ...pos, degree: '1' }], onTap });
    await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    const board = screen.getByTestId('fretboard-svg');
    const cell = screen.getByRole('button', { name: `String ${pos.string}, fret ${pos.fret}` });
    cell.element().scrollIntoView({ block: 'center' });
    for (const position of cellPoints(board.element(), cell.element())) {
      await board.click({ position });
    }
    expect(onTap.mock.calls.map(([p]) => p)).toEqual(Array(5).fill(pos));
  });

  it('keeps every cell at least 44 by 44 px', async () => {
    const screen = await vertical({ fretRange: [0, 24], onTap: () => {} });
    await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    expect(screen.container.querySelectorAll('[role="button"]')).toHaveLength(6 * 25);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });

  it('centres each marker in its cell and keeps its label upright', async () => {
    const screen = await vertical({
      markers: [
        { string: 2, fret: 3, degree: 'b3' },
        { string: 5, fret: 10, degree: '1' },
      ],
      onTap: () => {},
    });
    await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    for (const marker of all(screen.container, '[data-marker]')) {
      const name = `String ${marker.getAttribute('data-string-pos')}, fret ${marker.getAttribute('data-fret-pos')}`;
      const cell = box(screen.getByRole('button', { name }).element());
      const shape = box(marker.querySelector('[data-marker-shape]')!);
      expect(shape.left + shape.width / 2).toBeCloseTo(cell.left + cell.width / 2, 0);
      expect(shape.top + shape.height / 2).toBeCloseTo(cell.top + cell.height / 2, 0);
    }
    for (const label of all(screen.container, '[data-marker] text'))
      expect(upright(label)).toBe(true);
  });

  it('writes the open strings above the nut, low E first, and the fret numbers beside the neck', async () => {
    const screen = await vertical();
    const root = screen.container;
    await expect.poll(() => drawnVertical(root)).toBe(true);
    const labels = all(root, '[data-open-label]').sort((a, b) => box(a).left - box(b).left);
    expect(labels.map((l) => l.textContent)).toEqual(
      [6, 5, 4, 3, 2, 1].map((s) => openNote(TUNINGS.standard, s).pc),
    );
    const nut = box(root.querySelector('[data-nut]')!);
    for (const label of labels) expect(box(label).bottom).toBeLessThanOrEqual(nut.top);
    const lowE = box(stringEl(root, 6)).left;
    const numbers = all(root, '[data-fret-number]');
    expect(numbers).toHaveLength(12);
    for (const n of numbers) {
      expect(box(n).right).toBeLessThan(lowE);
      // Upright, and level with its own fret.
      expect(upright(n)).toBe(true);
      const col = box(root.querySelector(`[data-fret-column="${n.textContent}"]`)!);
      expect(box(n).top + box(n).height / 2).toBeCloseTo(col.top + col.height / 2, -1);
    }
  });

  it('draws a selection and a press over the cell they belong to', async () => {
    const screen = await vertical({ multiSelect: true });
    await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    const cell = screen.getByRole('button', { name: 'String 5, fret 9' });
    await cell.click();
    const selected = screen.container.querySelector('[data-selected="5:9"]')!;
    cell.element().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    await expect.poll(() => screen.container.querySelector('[data-pressed="5:9"]')).not.toBeNull();
    const pressed = screen.container.querySelector('[data-pressed="5:9"]')!;
    const c = box(cell.element());
    for (const mark of [selected, pressed]) {
      const b = box(mark);
      expect(b.left + b.width / 2).toBeCloseTo(c.left + c.width / 2, 0);
      expect(b.top + b.height / 2).toBeCloseTo(c.top + c.height / 2, 0);
      expect(b.width).toBeGreaterThan(c.width - 3);
      expect(b.height).toBeGreaterThan(c.height - 3);
    }
  });

  it('moves with the arrow keys the way the board is drawn', async () => {
    const screen = await vertical({ onTap: () => {} });
    await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    const focused = () => document.activeElement!.getAttribute('aria-label');
    // The "Vertical view" button comes first, then the board's one tab stop.
    await userEvent.tab();
    expect(document.activeElement!.textContent).toBe('Vertical view');
    await userEvent.tab();
    expect(focused()).toBe('String 1, fret 0');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(focused()).toBe('String 1, fret 2');
    await userEvent.keyboard('{ArrowLeft}');
    expect(focused()).toBe('String 2, fret 2');
    await userEvent.keyboard('{ArrowRight}{ArrowUp}');
    expect(focused()).toBe('String 1, fret 1');
  });

  it('never scrolls sideways, even with 24 frets, and has no mini-map', async () => {
    const screen = await vertical({ fretRange: [0, 24] });
    await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    const el = screen.getByTestId('fretboard-scroll').element();
    expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    expect(screen.container.querySelector('[data-minimap-thumb]')).toBeNull();
  });

  describe('the toggle button', () => {
    it('shows in portrait when the range needs panning and switches both ways', async () => {
      const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 12]} />);
      const toggle = screen.getByRole('button', { name: 'Vertical view' });
      await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
      expect(drawnHorizontal(screen.container)).toBe(true);
      expect(smallTapTargets(toggle.element().parentElement!)).toEqual([]);
      await toggle.click();
      await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => drawnVertical(screen.container)).toBe(true);
      await toggle.click();
      await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(() => drawnHorizontal(screen.container)).toBe(true);
    });

    it('tells a parent that controls the view, and draws what the parent says', async () => {
      const onOrientationChange = vi.fn();
      const screen = await render(
        <Fretboard
          tuning={TUNINGS.standard}
          fretRange={[0, 12]}
          orientation="horizontal"
          onOrientationChange={onOrientationChange}
        />,
      );
      await screen.getByRole('button', { name: 'Vertical view' }).click();
      expect(onOrientationChange).toHaveBeenCalledWith('vertical');
      expect(drawnHorizontal(screen.container)).toBe(true);
    });

    it('is not offered, and the board stays horizontal, when the range fits without panning', async () => {
      const screen = await vertical({ fretRange: [0, 5] });
      await expect.poll(() => drawnHorizontal(screen.container)).toBe(true);
      expect(screen.container.querySelector('button')).toBeNull();
    });

    it('is not offered in landscape, where the board is always horizontal', async () => {
      const screen = await vertical();
      await expect.poll(() => drawnVertical(screen.container)).toBe(true);
      await page.viewport(844, 390);
      await expect.poll(() => drawnHorizontal(screen.container)).toBe(true);
      expect(screen.container.querySelector('button')).toBeNull();
      await page.viewport(390, 844);
      await expect.poll(() => drawnVertical(screen.container)).toBe(true);
    });
  });
});
