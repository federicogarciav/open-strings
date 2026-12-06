import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Fretboard, type FretMarker, type MarkerLabels } from '../fretboard';
import { useSettingsStore } from '../storage';
import {
  TUNINGS,
  TUNING_IDS,
  pentatonicBox,
  type FretPos,
  type FretRange,
  type Tuning,
  type TuningId,
} from '../theory';
import { Chip } from '../ui';

const TUNING_NAMES: Record<TuningId, string> = {
  standard: 'Standard',
  dropD: 'Drop D',
  facgce: 'FACGCE',
};
const RANGES: FretRange[] = [
  [0, 5],
  [0, 12],
  [5, 8],
  [0, 24],
];
const LABELS: { id: MarkerLabels; name: string }[] = [
  { id: 'degrees', name: 'Degrees' },
  { id: 'names', name: 'Note names' },
  { id: 'none', name: 'No labels' },
];
type MarkerSet = 'none' | 'pent' | 'variants';
const MARKER_SETS: { id: MarkerSet; name: string }[] = [
  { id: 'none', name: 'No markers' },
  { id: 'pent', name: 'A minor pentatonic box 1' },
  { id: 'variants', name: 'Variants and pulse' },
];

function parseRange(text: string | null): FretRange | undefined {
  const match = /^(\d+)-(\d+)$/.exec(text ?? '');
  if (!match) return undefined;
  const range: FretRange = [Number(match[1]), Number(match[2])];
  return range[0] <= range[1] && range[1] <= 24 ? range : undefined;
}

const formatRange = ([from, to]: FretRange) => `${from}-${to}`;
const rangeName = ([from, to]: FretRange) => `${from}–${to}`;

function pickOne<T extends string>(value: string | null, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/** A minor pentatonic box 1, computed by src/theory for the tuning. */
function markersFor(set: MarkerSet, tuning: Tuning): FretMarker[] {
  if (set === 'none') return [];
  const box = pentatonicBox('A', 'minorPent', 1, tuning).map((n): FretMarker => ({
    string: n.string,
    fret: n.fret,
    degree: n.label,
    name: n.note.pc,
  }));
  if (set === 'pent') return box;
  // Strings 1 and 2 ghost, 3 and 4 outline, 5 and 6 filled; the roots pulse.
  return box.map((m) => ({
    ...m,
    variant: m.string <= 2 ? 'ghost' : m.string <= 4 ? 'outline' : 'filled',
    pulse: m.degree === '1',
  }));
}

function Controls({ title, children }: { title: string; children: ReactNode }) {
  const id = `fretboard-controls-${title.toLowerCase()}`;
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-heading">
        {title}
      </h2>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

const describe = (p: FretPos) => `string ${p.string}, fret ${p.fret}`;

/**
 * `#/dev/fretboard`: the fretboard with every option, for review, e2e and the visual baselines.
 * The state lives in the URL query (tuning, range, focus, labels, markers, multi, view) so tests can
 * open any combination directly.
 */
export function DevFretboard() {
  const [params, setParams] = useSearchParams();
  // The URL wins; without one, the board starts from the Tuning setting.
  const savedTuning = useSettingsStore((s) => s.settings.tuning);
  const tuningId = pickOne(params.get('tuning'), TUNING_IDS, savedTuning);
  const range = parseRange(params.get('range')) ?? [0, 12];
  const focus = parseRange(params.get('focus'));
  const labels = pickOne(
    params.get('labels'),
    LABELS.map((l) => l.id),
    'degrees',
  );
  const markerSet = pickOne(
    params.get('markers'),
    MARKER_SETS.map((m) => m.id),
    'none',
  );
  const multi = params.get('multi') === '1';
  const view = params.get('view') === 'vertical' ? 'vertical' : 'horizontal';
  const tuning = TUNINGS[tuningId];
  const [readout, setReadout] = useState('Tap a fret.');

  // One setParams call per click: react-router builds each call from the same render's params,
  // so a second call in the same click would undo the first.
  const set = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );

  return (
    // Outside AppShell, so it keeps clear of a landscape notch itself, as AppShell does.
    <main className="mx-auto flex max-w-5xl flex-col gap-4 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-16 pl-[max(1rem,env(safe-area-inset-left))]">
      <h1 className="text-title leading-tight">Fretboard playground</h1>
      <Fretboard
        // A new tuning, range or mode starts a fresh board: no leftover selection or focus.
        key={`${tuningId}|${formatRange(range)}|${multi}`}
        tuning={tuning}
        fretRange={range}
        highlightRange={focus}
        markers={markersFor(markerSet, tuning)}
        labels={labels}
        multiSelect={multi}
        orientation={view}
        onOrientationChange={(next) => set({ view: next === 'vertical' ? next : null })}
        onTap={(pos) => {
          if (!multi) setReadout(`Tapped ${describe(pos)}`);
        }}
        onSelectionChange={(positions) =>
          setReadout(
            positions.length === 0
              ? 'Nothing selected.'
              : `Selected ${positions.map(describe).join('; ')}`,
          )
        }
      />
      <p data-testid="tap-readout" aria-live="polite" className="text-body text-muted">
        {readout}
      </p>

      <Controls title="Tuning">
        {TUNING_IDS.map((id) => (
          <Chip key={id} selected={id === tuningId} onClick={() => set({ tuning: id })}>
            {TUNING_NAMES[id]}
          </Chip>
        ))}
      </Controls>
      <Controls title="Frets">
        {RANGES.map((r) => (
          <Chip
            key={formatRange(r)}
            selected={formatRange(r) === formatRange(range)}
            // A new range is a new question: the old focus may not even be on it.
            onClick={() => set({ focus: null, range: formatRange(r) })}
          >
            {rangeName(r)}
          </Chip>
        ))}
      </Controls>
      <Controls title="Markers">
        {MARKER_SETS.map((m) => (
          <Chip key={m.id} selected={m.id === markerSet} onClick={() => set({ markers: m.id })}>
            {m.name}
          </Chip>
        ))}
      </Controls>
      <Controls title="Labels">
        {LABELS.map((l) => (
          <Chip key={l.id} selected={l.id === labels} onClick={() => set({ labels: l.id })}>
            {l.name}
          </Chip>
        ))}
      </Controls>
      <Controls title="Tapping">
        <Chip selected={multi} onClick={() => set({ multi: multi ? null : '1' })}>
          Multi-select
        </Chip>
      </Controls>
    </main>
  );
}
