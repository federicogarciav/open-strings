import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import {
  noteAt,
  openNote,
  stringCount,
  type FretPos,
  type FretRange,
  type PitchClass,
  type Tuning,
} from '../theory';
import { useMotionAttr } from '../ui/motion';
import { useOrientation } from '../ui/useOrientation';
import {
  STRING_SPACING,
  fitWindow,
  fretAtX,
  inlaysFor,
  layoutFrets,
  scrollLeftToCenter,
  snapLayout,
  stringWidth,
  type FretLayout,
} from './layout';
import { Marker, type MarkerVariant } from './Marker';

export type FretMarker = FretPos & {
  /** Degree label as src/theory spells it ('1', 'b3', '5'...). Picks the color; '1' is the root. */
  degree?: string;
  /** Spelled note name. Defaults to the tuning's note at that spot. */
  name?: PitchClass;
  /** Explicit text, shown whatever the labels setting is (unless it is 'none'). */
  label?: string;
  variant?: MarkerVariant;
  pulse?: boolean;
};

/** What markers show inside them. */
/** The same values as `Settings.labels` (docs/PLAN.md section 4). */
export type MarkerLabels = 'names' | 'degrees' | 'none';

export type FretboardProps = {
  tuning: Tuning;
  /** The frets drawn, inclusive. */
  fretRange: FretRange;
  markers?: readonly FretMarker[];
  labels?: MarkerLabels;
  /** The frets a question is about. In portrait the window is fitted to them. */
  highlightRange?: FretRange;
  /** Called with the cell tapped (or chosen with Enter or Space). */
  onTap?: (pos: FretPos) => void;
  /** Tapping toggles cells on and off; onSelectionChange gets the whole selection. */
  multiSelect?: boolean;
  onSelectionChange?: (positions: FretPos[]) => void;
  /** Cells are buttons. Defaults to on when there is a tap handler or multi-select. */
  interactive?: boolean;
  /** The start of the board's accessible name. */
  label?: string;
};

const NUMBER_ROW = 22;
const NUT_WIDTH = 6;
const WIRE_WIDTH = 2;
const INLAY_RADIUS = 6;
const SELECTED_BORDER = 2;
/** How long after the player's last input a scroll still counts as theirs. */
const INTENT_MS = 500;

const posKey = (p: FretPos) => `${p.string}:${p.fret}`;
const parseKey = (key: string): FretPos => {
  const [string, fret] = key.split(':').map(Number) as [number, number];
  return { string, fret };
};
/** State that belongs to one board: it is dropped when the tuning or range changes. */
type Owned<T> = { board: string; value: T };
const NO_CELLS: FretPos[] = [];
const samePos = (a: FretPos, b: FretPos) => a.string === b.string && a.fret === b.fret;
const rowCenter = (string: number) => (string - 1) * STRING_SPACING + STRING_SPACING / 2;
const columnOf = (layout: FretLayout, fret: number) => layout.columns[fret - layout.range[0]]!;
const centerOf = (layout: FretLayout, fret: number) => {
  const col = columnOf(layout, fret);
  return col.x + col.width / 2;
};

/** Wood, inlays, nut, fret wires, strings and fret numbers: everything that never changes on tap. */
function Neck({ layout, strings }: { layout: FretLayout; strings: number }) {
  const [from, to] = layout.range;
  const height = strings * STRING_SPACING;
  const wires: number[] = [];
  for (let wire = from === 0 ? 1 : from - 1; wire <= to; wire++) wires.push(wire);
  // Wire k sits after fret k; the first and last are pulled in so they aren't cut in half.
  const wireX = (wire: number) => {
    const x = wire < from ? 0 : columnOf(layout, wire).x + columnOf(layout, wire).width;
    return Math.min(Math.max(x, WIRE_WIDTH / 2), layout.width - WIRE_WIDTH / 2);
  };
  const nutX = from === 0 ? columnOf(layout, 0).width : null;

  return (
    <g aria-hidden="true">
      <rect x={0} y={0} width={layout.width} height={height} style={{ fill: 'var(--wood)' }} />
      {layout.columns.map((col) => (
        <rect
          key={col.fret}
          data-fret-column={col.fret}
          x={col.x}
          y={0}
          width={col.width}
          height={height}
          fill="transparent"
        />
      ))}
      {inlaysFor(layout.range).flatMap(({ fret, double }) =>
        (double ? [height / 2 - STRING_SPACING, height / 2 + STRING_SPACING] : [height / 2]).map(
          (cy) => (
            <circle
              key={`${fret}-${cy}`}
              data-inlay={fret}
              cx={centerOf(layout, fret)}
              cy={cy}
              r={INLAY_RADIUS}
              style={{ fill: 'var(--inlay)' }}
            />
          ),
        ),
      )}
      {wires.map((wire) => (
        <line
          key={wire}
          data-fret-wire={wire}
          x1={wireX(wire)}
          x2={wireX(wire)}
          y1={0}
          y2={height}
          style={{ stroke: 'var(--fret)', strokeWidth: WIRE_WIDTH }}
        />
      ))}
      {nutX !== null && (
        <rect
          data-nut=""
          x={nutX - NUT_WIDTH / 2}
          y={0}
          width={NUT_WIDTH}
          height={height}
          style={{ fill: 'var(--inlay)' }}
        />
      )}
      {Array.from({ length: strings }, (_, i) => i + 1).map((string) => (
        <line
          key={string}
          data-string={string}
          x1={0}
          x2={layout.width}
          y1={rowCenter(string)}
          y2={rowCenter(string)}
          strokeWidth={stringWidth(string)}
          style={{ stroke: 'var(--string)' }}
        />
      ))}
      {layout.columns
        .filter((col) => col.fret > 0)
        .map((col) => (
          <text
            key={col.fret}
            data-fret-number={col.fret}
            x={centerOf(layout, col.fret)}
            y={height + NUMBER_ROW / 2 + 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={13}
            style={{ fill: 'var(--text-muted)' }}
          >
            {col.fret}
          </text>
        ))}
    </g>
  );
}

/** Where the window sits on the whole neck, under the board in portrait. */
function MiniMap(props: { layout: FretLayout; scrollLeft: number; viewportWidth: number }) {
  const { layout, scrollLeft, viewportWidth } = props;
  const [from, to] = layout.range;
  const first = fretAtX(layout, scrollLeft + 0.5);
  const last = fretAtX(layout, scrollLeft + viewportWidth - 0.5);
  return (
    <div
      role="img"
      aria-label={`Frets ${first} to ${last} of ${from} to ${to} in view`}
      className="relative mt-2 h-1.5 w-full rounded-[3px] bg-border"
    >
      <div
        data-minimap-thumb=""
        className="absolute inset-y-0 rounded-[3px] bg-muted"
        style={{
          left: `${(scrollLeft / layout.width) * 100}%`,
          width: `${(Math.min(viewportWidth, layout.width) / layout.width) * 100}%`,
        }}
      />
    </div>
  );
}

/**
 * The guitar neck: nut on the left, high e on top (section 7). Draws markers in degree colors and,
 * when interactive, makes every fret cell a button. In portrait it shows a 5 to 7 fret window
 * that pans with a swipe; in landscape 0 to 12 (or 15) at once.
 */
export function Fretboard({
  tuning,
  fretRange,
  markers = [],
  labels = 'degrees',
  highlightRange,
  onTap,
  multiSelect = false,
  onSelectionChange,
  interactive = onTap !== undefined || multiSelect,
  label = 'Fretboard',
}: FretboardProps) {
  const [from, to] = fretRange;
  const focusFrom = highlightRange?.[0];
  const focusTo = highlightRange?.[1];
  const strings = stringCount(tuning);
  const orientation = useOrientation();
  const motion = useMotionAttr();

  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  const fit = useMemo(
    () =>
      fitWindow({
        range: [from, to],
        focus: focusFrom === undefined || focusTo === undefined ? undefined : [focusFrom, focusTo],
        viewportWidth,
        orientation,
      }),
    [from, to, focusFrom, focusTo, viewportWidth, orientation],
  );
  // Drawn on whole pixels, so no column comes out a hair under 44 px.
  const layout = useMemo(
    () => snapLayout(layoutFrets([from, to], fit.scale)),
    [from, to, fit.scale],
  );

  // The board's own width, kept up to date through rotations and resizes.
  useLayoutEffect(() => {
    const el = scrollRef.current!;
    const measure = () => setViewportWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The fret in the middle of the view. Rotating or resizing keeps it in view.
  const anchor = useRef<number | null>(null);
  // The layout, width and scroll position this component last set.
  const placed = useRef<{ key: string; layout: FretLayout | null; width: number; left: number }>({
    key: '',
    layout: null,
    width: 0,
    left: 0,
  });
  const windowFrom = fit.window[0];
  useLayoutEffect(() => {
    const el = scrollRef.current!;
    if (viewportWidth === 0) return;
    const key = `${from}-${to}|${focusFrom}-${focusTo}`;
    if (placed.current.key !== key || anchor.current === null) {
      // A new range or question: start at the fitted window.
      el.scrollLeft = columnOf(layout, windowFrom).x;
      anchor.current = fretAtX(layout, el.scrollLeft + viewportWidth / 2);
    } else {
      el.scrollLeft = scrollLeftToCenter(layout, anchor.current, viewportWidth);
    }
    placed.current = { key, layout, width: viewportWidth, left: el.scrollLeft };
    setScrollLeft(el.scrollLeft);
  }, [layout, viewportWidth, windowFrom, from, to, focusFrom, focusTo]);

  // When the player last touched, wheeled, keyed or focused into the board. Scrolls soon after
  // that are theirs; each one extends the window, so a long momentum fling still counts.
  const lastIntent = useRef(-Infinity);
  useEffect(() => {
    const el = scrollRef.current!;
    const note = () => (lastIntent.current = performance.now());
    const events = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'focusin'] as const;
    for (const type of events) el.addEventListener(type, note, { passive: true });
    return () => events.forEach((type) => el.removeEventListener(type, note));
  }, []);

  const onScroll = () => {
    const el = scrollRef.current!;
    const { layout: current, width, left } = placed.current;
    // Mid-rotation the box has its new width but the old layout; the re-layout will place it.
    // The echo of a position set above changes nothing either.
    if (current && el.clientWidth === width && Math.abs(el.scrollLeft - left) >= 1) {
      const now = performance.now();
      if (now - lastIntent.current < INTENT_MS) {
        // The player panned: the fret in the middle is the new anchor.
        lastIntent.current = now;
        anchor.current = fretAtX(current, el.scrollLeft + width / 2);
        placed.current.left = el.scrollLeft;
      } else {
        // Nobody asked for this scroll. It is the browser clamping the position during a quick
        // rotation there and back, which leaves the width where it was and so never re-lays out.
        el.scrollLeft = left;
      }
    }
    setScrollLeft(el.scrollLeft);
  };

  // Interaction: one roving tab stop, the pressed cell, the multi-select selection. Each belongs
  // to one board (tuning and range): a new range starts them empty, so none of them can point at
  // a fret the board no longer draws.
  const board = `${tuning.id}|${strings}|${from}-${to}`;
  const [activeState, setActiveState] = useState<Owned<FretPos | null>>({ board, value: null });
  const [pressedState, setPressedState] = useState<Owned<string | null>>({ board, value: null });
  const [selectionState, setSelectionState] = useState<Owned<FretPos[]>>({ board, value: [] });
  const active = activeState.board === board ? activeState.value : null;
  const pressed = pressedState.board === board ? pressedState.value : null;
  const selection = selectionState.board === board ? selectionState.value : NO_CELLS;
  const setActive = (pos: FretPos) => setActiveState({ board, value: pos });
  const setPressed = (key: string | null) => setPressedState({ board, value: key });
  const setSelection = (positions: FretPos[]) => setSelectionState({ board, value: positions });
  const svgRef = useRef<SVGSVGElement>(null);
  const tabStop = active ?? { string: 1, fret: windowFrom };

  const activate = useCallback(
    (pos: FretPos) => {
      onTap?.(pos);
      if (!multiSelect) return;
      const next = selection.some((p) => samePos(p, pos))
        ? selection.filter((p) => !samePos(p, pos))
        : [...selection, pos];
      setSelection(next);
      onSelectionChange?.(next);
    },
    // setSelection only depends on `board`, which `selection` already changes with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onTap, multiSelect, selection, onSelectionChange],
  );

  const moveFocus = (pos: FretPos) => {
    setActive(pos);
    svgRef.current?.querySelector<SVGRectElement>(`[data-cell="${posKey(pos)}"]`)?.focus();
  };

  // One set of handlers on the <svg> serves every cell: 150 cells with their own handlers made
  // a 24-fret board miss the frame budget.
  const cellOf = (target: EventTarget): FretPos | null => {
    const key = (target as Element).getAttribute?.('data-cell');
    return key ? parseKey(key) : null;
  };
  const withCell = (handle: (pos: FretPos) => void) => (event: SyntheticEvent) => {
    const pos = cellOf(event.target);
    if (pos) handle(pos);
  };
  const release = () => setPressed(null);

  const onCellKey = (event: KeyboardEvent, pos: FretPos) => {
    const clampFret = (fret: number) => Math.min(Math.max(fret, from), to);
    const clampString = (string: number) => Math.min(Math.max(string, 1), strings);
    const moves: Record<string, FretPos> = {
      ArrowRight: { string: pos.string, fret: clampFret(pos.fret + 1) },
      ArrowLeft: { string: pos.string, fret: clampFret(pos.fret - 1) },
      ArrowDown: { string: clampString(pos.string + 1), fret: pos.fret },
      ArrowUp: { string: clampString(pos.string - 1), fret: pos.fret },
      Home: { string: pos.string, fret: from },
      End: { string: pos.string, fret: to },
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveFocus(move);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate(pos);
    }
  };

  const neck = useMemo(() => <Neck layout={layout} strings={strings} />, [layout, strings]);

  const markerEls = useMemo(
    () =>
      markers
        // A marker off this board (another range, or a string the tuning lacks) is not drawn.
        .filter((m) => m.fret >= from && m.fret <= to && m.string >= 1 && m.string <= strings)
        .map((m) => {
          const name = m.name ?? noteAt(tuning, m).pc;
          const shown =
            labels === 'none' ? undefined : (m.label ?? (labels === 'names' ? name : m.degree));
          const description = [name, m.degree && `degree ${m.degree}`, `string ${m.string}`]
            .filter(Boolean)
            .concat(`fret ${m.fret}`)
            .join(', ');
          return (
            <Marker
              key={posKey(m)}
              cx={centerOf(layout, m.fret)}
              cy={rowCenter(m.string)}
              string={m.string}
              fret={m.fret}
              degree={m.degree}
              text={shown}
              description={description}
              variant={m.variant ?? 'filled'}
              pulse={m.pulse ?? false}
              motion={motion}
            />
          );
        }),
    [markers, tuning, labels, layout, motion, from, to, strings],
  );

  // Selected cells get an ivory border, which reads at 3:1 or better on the wood (WCAG 1.4.11);
  // a press is only a light fill, so a leftover press never looks like a selection.
  const highlights = [
    ...selection.map((p) => ({ pos: p, kind: 'selected' as const })),
    ...(pressed === null ? [] : [{ pos: parseKey(pressed), kind: 'pressed' as const }]),
  ];

  const stopKey = posKey(tabStop);
  const cells = useMemo(() => {
    if (!interactive) return null;
    const selected = new Set(selection.map(posKey));
    const rects = [];
    for (let string = 1; string <= strings; string++) {
      for (const col of layout.columns) {
        const key = `${string}:${col.fret}`;
        rects.push(
          <rect
            key={key}
            data-cell={key}
            role="button"
            aria-label={`String ${string}, fret ${col.fret}`}
            aria-pressed={multiSelect ? selected.has(key) : undefined}
            tabIndex={key === stopKey ? 0 : -1}
            x={col.x}
            y={(string - 1) * STRING_SPACING}
            width={col.width}
            height={STRING_SPACING}
            fill="transparent"
            className="cursor-pointer outline-none focus-visible:stroke-on-primary focus-visible:stroke-2"
          />,
        );
      }
    }
    return rects;
  }, [interactive, strings, layout, multiSelect, selection, stopKey]);

  const neckHeight = strings * STRING_SPACING;
  const scrollable = layout.width > viewportWidth + 1;
  const showMiniMap = orientation === 'portrait' && viewportWidth > 0 && scrollable;
  const name = `${label}: ${tuning.name}, frets ${from} to ${to}`;

  return (
    <div data-testid="fretboard" className="flex w-full items-start gap-1.5">
      <div aria-hidden="true" className="flex w-6 shrink-0 flex-col">
        {Array.from({ length: strings }, (_, i) => i + 1).map((string) => (
          <div
            key={string}
            data-open-label={string}
            className="flex items-center justify-end text-caption font-semibold text-muted"
            style={{ height: STRING_SPACING }}
          >
            {openNote(tuning, string).pc}
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          data-testid="fretboard-scroll"
          role="group"
          aria-label={name}
          // A read-only board that scrolls must be reachable from the keyboard to scroll it.
          tabIndex={!interactive && scrollable ? 0 : undefined}
          onScroll={onScroll}
          className="overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-ui focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
        >
          <svg
            ref={svgRef}
            data-testid="fretboard-svg"
            width={layout.width}
            height={neckHeight + NUMBER_ROW}
            viewBox={`0 0 ${layout.width} ${neckHeight + NUMBER_ROW}`}
            className="block select-none [-webkit-tap-highlight-color:transparent]"
            // Delegated from the cells (role="button" rects), which are the interactive elements.
            onPointerDown={withCell((pos) => setPressed(posKey(pos)))}
            onPointerUp={release}
            onPointerCancel={release}
            onPointerOut={release}
            onFocus={withCell(setActive)}
            onClick={withCell(activate)}
            onKeyDown={(event) => {
              const pos = cellOf(event.target);
              if (pos) onCellKey(event, pos);
            }}
          >
            {/* Nothing to draw until the width is known: the first pass would be thrown away. */}
            {viewportWidth > 0 && neck}
            {viewportWidth > 0 &&
              highlights.map(({ pos, kind }) => {
                const col = columnOf(layout, pos.fret);
                const selected = kind === 'selected';
                // The border is drawn inside the cell, so neighbouring borders never overlap.
                const inset = selected ? SELECTED_BORDER / 2 : 0;
                return (
                  <rect
                    key={`${kind}-${posKey(pos)}`}
                    {...{ [`data-${kind}`]: posKey(pos) }}
                    aria-hidden="true"
                    x={col.x + inset}
                    y={(pos.string - 1) * STRING_SPACING + inset}
                    width={col.width - 2 * inset}
                    height={STRING_SPACING - 2 * inset}
                    style={{
                      fill: 'var(--on-primary)',
                      fillOpacity: 0.18,
                      stroke: selected ? 'var(--on-primary)' : 'none',
                      strokeWidth: selected ? SELECTED_BORDER : 0,
                    }}
                  />
                );
              })}
            {viewportWidth > 0 && markerEls}
            {viewportWidth > 0 && cells}
          </svg>
        </div>
        {showMiniMap && (
          <MiniMap layout={layout} scrollLeft={scrollLeft} viewportWidth={viewportWidth} />
        )}
      </div>
    </div>
  );
}
