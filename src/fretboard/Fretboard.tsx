import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { useAudio } from '../audio';
import {
  noteAt,
  openNote,
  stringCount,
  type FretPos,
  type FretRange,
  type PitchClass,
  type Tuning,
} from '../theory';
import { Chip } from '../ui/Chip';
import { useMotionAttr } from '../ui/motion';
import { useOrientation } from '../ui/useOrientation';
import {
  STRING_SPACING,
  VERTICAL_FRET_SCALE,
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
import './fretboard.css';

export type FretMarker = FretPos & {
  /** Degree label as src/theory spells it ('1', 'b3', '5'...). Picks the color; '1' is the root. */
  degree?: string;
  /** Spelled note name. Defaults to the tuning's note at that spot. */
  name?: PitchClass;
  /** Explicit text, shown whatever the labels setting is (unless it is 'none'). */
  label?: string;
  variant?: MarkerVariant;
  pulse?: boolean;
  /** Said to screen readers after the position, like "your answer, wrong". */
  note?: string;
};

/** What markers show inside them: the same values as `Settings.labels` (docs/PLAN.md section 4). */
export type MarkerLabels = 'names' | 'degrees' | 'none';

/** Across like tab (nut on the left), or down like a chord chart (nut on top, low E on the left). */
export type BoardOrientation = 'horizontal' | 'vertical';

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
  /**
   * The vertical view is drawn only in portrait, and only when the range doesn't fit across
   * without panning; anywhere else the board is horizontal. Leave it out and the board's own
   * "Vertical view" button decides.
   */
  orientation?: BoardOrientation;
  /** Called with the view the player asks for with the "Vertical view" button. */
  onOrientationChange?: (orientation: BoardOrientation) => void;
  /** Names the open strings beside the nut. Off keeps their place but leaves them blank. */
  openNames?: boolean;
};

const NUMBER_ROW = 22;
/** The open-string names above the nut on the vertical board. */
const OPEN_ROW = 22;
const NUT_WIDTH = 6;
/** As .fb-wire draws it in fretboard.css. */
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

/**
 * Wood, inlays, nut, fret wires, strings and fret numbers: everything that never changes on tap.
 * It is built as markup, not React elements. It never changes while a board is mounted, and the
 * hundred or so nodes as elements were a good part of a 24-fret board's mount. Every value is a
 * number from the layout, so nothing here needs escaping.
 */
function neckMarkup(layout: FretLayout, strings: number, vertical: boolean): string {
  const [from, to] = layout.range;
  const height = strings * STRING_SPACING;
  // Wire k sits after fret k; the first and last are pulled in so they aren't cut in half.
  const wireX = (wire: number) => {
    const x = wire < from ? 0 : columnOf(layout, wire).x + columnOf(layout, wire).width;
    return Math.min(Math.max(x, WIRE_WIDTH / 2), layout.width - WIRE_WIDTH / 2);
  };
  const parts = [`<rect class="fb-wood" x="0" y="0" width="${layout.width}" height="${height}"/>`];
  for (const col of layout.columns) {
    parts.push(
      `<rect data-fret-column="${col.fret}" class="fb-clear" x="${col.x}" y="0" width="${col.width}" height="${height}"/>`,
    );
  }
  for (const { fret, double } of inlaysFor(layout.range)) {
    const rows = double ? [height / 2 - STRING_SPACING, height / 2 + STRING_SPACING] : [height / 2];
    for (const cy of rows) {
      parts.push(
        `<circle data-inlay="${fret}" class="fb-inlay" cx="${centerOf(layout, fret)}" cy="${cy}" r="${INLAY_RADIUS}"/>`,
      );
    }
  }
  for (let wire = from === 0 ? 1 : from - 1; wire <= to; wire++) {
    const x = wireX(wire);
    parts.push(
      `<line data-fret-wire="${wire}" class="fb-wire" x1="${x}" x2="${x}" y1="0" y2="${height}"/>`,
    );
  }
  if (from === 0) {
    const nutX = columnOf(layout, 0).width;
    parts.push(
      `<rect data-nut="" class="fb-inlay" x="${nutX - NUT_WIDTH / 2}" y="0" width="${NUT_WIDTH}" height="${height}"/>`,
    );
  }
  for (let string = 1; string <= strings; string++) {
    const y = rowCenter(string);
    parts.push(
      `<line data-string="${string}" class="fb-string" x1="0" x2="${layout.width}" y1="${y}" y2="${y}" stroke-width="${stringWidth(string)}"/>`,
    );
  }
  const y = height + NUMBER_ROW / 2 + 2;
  for (const col of layout.columns) {
    if (col.fret === 0) continue;
    const x = centerOf(layout, col.fret);
    // The vertical board turns the whole neck; each number turns back to read upright.
    const turn = vertical ? ` transform="rotate(-90 ${x} ${y})"` : '';
    parts.push(
      `<text data-fret-number="${col.fret}" class="fb-label" x="${x}" y="${y}"${turn}>${col.fret}</text>`,
    );
  }
  return parts.join('');
}

/** The thumb is the window's share of the track, so moving it by scroll / window widths of itself
 * lines it up with the board. A percentage of its own width needs no measuring. */
const thumbAt = (scrollLeft: number, viewportWidth: number) =>
  `translateX(${(scrollLeft / Math.max(1, viewportWidth)) * 100}%)`;

/** How long a pan must rest before the board re-renders for where it ended up. */
const SETTLE_MS = 120;

/** Where the window sits on the whole neck, under the board in portrait. */
function MiniMap(props: {
  layout: FretLayout;
  scrollLeft: number;
  viewportWidth: number;
  thumbRef: RefObject<HTMLDivElement | null>;
}) {
  const { layout, scrollLeft, viewportWidth, thumbRef } = props;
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
        ref={thumbRef}
        data-minimap-thumb=""
        className="absolute inset-y-0 left-0 rounded-[3px] bg-muted"
        style={{
          width: `${(Math.min(viewportWidth, layout.width) / layout.width) * 100}%`,
          transform: thumbAt(scrollLeft, viewportWidth),
        }}
      />
    </div>
  );
}

/**
 * The guitar neck: nut on the left, high e on top (section 7). Draws markers in degree colors and,
 * when interactive, makes every fret cell a button. In portrait it shows a 5 to 7 fret window
 * that pans with a swipe; in landscape 0 to 12 (or 15) at once. In portrait a range that doesn't
 * fit across can be turned vertical (nut on top, low E on the left), and the page scrolls instead.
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
  orientation: orientationProp,
  onOrientationChange,
  openNames = true,
}: FretboardProps) {
  const [from, to] = fretRange;
  const focusFrom = highlightRange?.[0];
  const focusTo = highlightRange?.[1];
  const strings = stringCount(tuning);
  const screenOrientation = useOrientation();
  const motion = useMotionAttr();
  const audio = useAudio();

  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  // F16.4: during a pan only the mini-map thumb moves; the board re-renders once it settles.
  const thumbRef = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);

  const fit = useMemo(
    () =>
      fitWindow({
        range: [from, to],
        focus: focusFrom === undefined || focusTo === undefined ? undefined : [focusFrom, focusTo],
        viewportWidth,
        orientation: screenOrientation,
      }),
    [from, to, focusFrom, focusTo, viewportWidth, screenOrientation],
  );
  // Drawn on whole pixels, so no column comes out a hair under 44 px.
  const layout = useMemo(
    () => snapLayout(layoutFrets([from, to], fit.scale)),
    [from, to, fit.scale],
  );

  // The vertical view: only where the range would otherwise need panning, and only in portrait.
  const [ownChoice, setOwnChoice] = useState<BoardOrientation>('horizontal');
  const needsPanning = viewportWidth > 0 && layout.width > viewportWidth + 1;
  const canTurn = screenOrientation === 'portrait' && needsPanning;
  const vertical = canTurn && (orientationProp ?? ownChoice) === 'vertical';
  const verticalLayout = useMemo(
    () => snapLayout(layoutFrets([from, to], VERTICAL_FRET_SCALE)),
    [from, to],
  );
  // The layout drawn. The scroll logic below always works on the horizontal one.
  const drawn = vertical ? verticalLayout : layout;
  const turnView = () => {
    const next: BoardOrientation = vertical ? 'horizontal' : 'vertical';
    if (orientationProp === undefined) setOwnChoice(next);
    onOrientationChange?.(next);
  };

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
    // The vertical board doesn't scroll sideways. The anchor waits for the turn back.
    if (viewportWidth === 0 || vertical) return;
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
  }, [layout, viewportWidth, windowFrom, from, to, focusFrom, focusTo, vertical]);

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
    // Turning vertical shrinks the content and resets the scroll: that is no pan.
    if (vertical) return setScrollLeft(el.scrollLeft);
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
    if (thumbRef.current) thumbRef.current.style.transform = thumbAt(el.scrollLeft, el.clientWidth);
    clearTimeout(settle.current);
    settle.current = setTimeout(() => setScrollLeft(el.scrollLeft), SETTLE_MS);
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
      // Hearing the note is how the neck sticks (section 7). Silent when sound is off.
      audio.playNote(noteAt(tuning, pos));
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
    [audio, tuning, onTap, multiSelect, selection, onSelectionChange],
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
  // Cells slide out from under a still pointer during a pan: nothing pressed means nothing to redo.
  const release = () =>
    setPressedState((s) => (s.board === board && s.value === null ? s : { board, value: null }));

  const onCellKey = (event: KeyboardEvent, pos: FretPos) => {
    const clampFret = (fret: number) => Math.min(Math.max(fret, from), to);
    const clampString = (string: number) => Math.min(Math.max(string, 1), strings);
    // The arrows follow the drawing: up the neck is right across, down when vertical.
    const [upNeck, downNeck, towardLow, towardHigh] = vertical
      ? ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']
      : ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'];
    const moves: Record<string, FretPos> = {
      [upNeck]: { string: pos.string, fret: clampFret(pos.fret + 1) },
      [downNeck]: { string: pos.string, fret: clampFret(pos.fret - 1) },
      [towardLow]: { string: clampString(pos.string + 1), fret: pos.fret },
      [towardHigh]: { string: clampString(pos.string - 1), fret: pos.fret },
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

  const neck = useMemo(
    () => (
      <g
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: neckMarkup(drawn, strings, vertical) }}
      />
    ),
    [drawn, strings, vertical],
  );

  const markerEls = useMemo(
    () =>
      markers
        // A marker off this board (another range, or a string the tuning lacks) is not drawn.
        .filter((m) => m.fret >= from && m.fret <= to && m.string >= 1 && m.string <= strings)
        .map((m) => {
          const name = m.name ?? noteAt(tuning, m).pc;
          const shown =
            labels === 'none' ? undefined : (m.label ?? (labels === 'names' ? name : m.degree));
          // With no labels the names are hidden on purpose: screen readers don't get them either.
          const description = [
            labels !== 'none' && name,
            m.degree && `degree ${m.degree}`,
            `string ${m.string}`,
          ]
            .filter(Boolean)
            .concat(`fret ${m.fret}`, m.note ?? [])
            .join(', ');
          return (
            <Marker
              key={posKey(m)}
              cx={centerOf(drawn, m.fret)}
              cy={rowCenter(m.string)}
              string={m.string}
              fret={m.fret}
              degree={m.degree}
              text={shown}
              description={description}
              variant={m.variant ?? 'filled'}
              pulse={m.pulse ?? false}
              motion={motion}
              textRotation={vertical ? -90 : 0}
            />
          );
        }),
    [markers, tuning, labels, drawn, motion, from, to, strings, vertical],
  );

  // Selected cells get an ivory border, which reads at 3:1 or better on the wood (WCAG 1.4.11);
  // a press is only a light fill, so a leftover press never looks like a selection.
  const highlights = [
    ...selection.map((p) => ({ pos: p, kind: 'selected' as const })),
    ...(pressed === null ? [] : [{ pos: parseKey(pressed), kind: 'pressed' as const }]),
  ];

  const stopKey = posKey(tabStop);
  const measured = viewportWidth > 0;
  const cells = useMemo(() => {
    // Nothing to draw until the width is known: the first pass would be thrown away.
    if (!interactive || !measured) return null;
    const selected = new Set(selection.map(posKey));
    const rects = [];
    for (let string = 1; string <= strings; string++) {
      for (const col of drawn.columns) {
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
            className="fb-clear fb-cell"
          />,
        );
      }
    }
    return rects;
  }, [interactive, measured, strings, drawn, multiSelect, selection, stopKey]);

  const neckHeight = strings * STRING_SPACING;
  const scrollable = !vertical && layout.width > viewportWidth + 1;
  const showMiniMap = screenOrientation === 'portrait' && viewportWidth > 0 && scrollable;
  // Drawn across, then turned a quarter clockwise as a whole when vertical: the nut goes to the
  // top, low E to the left, and the fret numbers to the left of the neck.
  const across = neckHeight + NUMBER_ROW;
  const svgWidth = vertical ? across : drawn.width;
  const svgHeight = vertical ? OPEN_ROW + drawn.width : across;
  const turn = vertical ? `matrix(0 1 -1 0 ${across} ${OPEN_ROW})` : undefined;
  // Tuning names spell out the open strings, so they go when the open-string names do.
  const name = openNames
    ? `${label}: ${tuning.name}, frets ${from} to ${to}`
    : `${label}, frets ${from} to ${to}`;

  return (
    <div data-testid="fretboard" data-tuning={tuning.id} className="flex w-full flex-col">
      {canTurn && (
        <div className="mb-2 flex justify-end">
          <Chip selected={vertical} onClick={turnView}>
            Vertical view
          </Chip>
        </div>
      )}
      <div className="flex w-full items-start gap-1.5">
        {/* Kept when vertical, though empty, so the board measures the same width either way. */}
        <div aria-hidden="true" className="flex w-6 shrink-0 flex-col">
          {!vertical &&
            Array.from({ length: strings }, (_, i) => i + 1).map((string) => (
              <div
                key={string}
                data-open-label={string}
                className="flex items-center justify-end text-caption font-semibold text-muted"
                style={{ height: STRING_SPACING }}
              >
                {openNames ? openNote(tuning, string).pc : ''}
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
              width={svgWidth}
              height={svgHeight}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className={`block select-none [-webkit-tap-highlight-color:transparent] ${vertical ? 'mx-auto' : ''}`}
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
              {vertical && (
                <g aria-hidden="true">
                  {Array.from({ length: strings }, (_, i) => i + 1).map((string) => (
                    <text
                      key={string}
                      data-open-label={string}
                      className="fb-label fb-label-strong"
                      x={across - rowCenter(string)}
                      y={OPEN_ROW / 2}
                    >
                      {openNames ? openNote(tuning, string).pc : ''}
                    </text>
                  ))}
                </g>
              )}
              <g transform={turn}>
                {/* Nothing to draw until the width is known: the first pass would be thrown away. */}
                {viewportWidth > 0 && neck}
                {viewportWidth > 0 &&
                  highlights.map(({ pos, kind }) => {
                    const col = columnOf(drawn, pos.fret);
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
              </g>
            </svg>
          </div>
          {showMiniMap && (
            <MiniMap
              layout={layout}
              scrollLeft={scrollLeft}
              viewportWidth={viewportWidth}
              thumbRef={thumbRef}
            />
          )}
        </div>
      </div>
    </div>
  );
}
