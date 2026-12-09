import { useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { useAudio } from '../../audio';
import { Fretboard } from '../../fretboard';
import { useJamStore, type Jam } from '../../storage';
import {
  SCALE_IDS,
  TUNINGS,
  TUNING_IDS,
  chordShape,
  scaleName,
  scaleTriads,
  spellRoot,
  type DiatonicChord,
} from '../../theory';
import { Button, Chip, Sheet, useTitle } from '../../ui';
import { Choice } from '../profile/SettingsPanel';
import { JAM_RANGE, JAM_ROOTS, PRESETS, positionsFor, scaleMarkers } from './jam';

/** How long a press on a chord lasts before it strums instead of picking the chord. */
const LONG_PRESS_MS = 500;

const tuningName = (id: Jam['tuning']) => TUNINGS[id].name.split(' (')[0]!;
const positionName = (p: string) =>
  p === 'all' ? 'Whole neck' : p.startsWith('box') ? `Box ${p.at(-1)}` : `3NPS ${p.at(-1)}`;

/**
 * The chord strip: tap a chord to light its tones on the neck, tap it again to clear it. A long
 * press (or the context-menu key) strums it instead. The press is handled here, around the chips.
 */
function ChordStrip(props: {
  chords: DiatonicChord[];
  picked: string | null;
  onPick: (symbol: string | null) => void;
  onStrum: (chord: DiatonicChord) => void;
}) {
  const { chords, picked, onPick, onStrum } = props;
  const timer = useRef<number | null>(null);
  const strummed = useRef(false);
  const chordOf = (target: EventTarget) => {
    const symbol = (target as Element).closest('button')?.textContent;
    return chords.find((c) => c.symbol === symbol);
  };
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const onPointerDown = (event: PointerEvent) => {
    const chord = chordOf(event.target);
    if (!chord) return;
    cancel();
    strummed.current = false;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      strummed.current = true;
      onStrum(chord);
    }, LONG_PRESS_MS);
  };
  // The click that ends a long press must not pick the chord too.
  const onClickCapture = (event: MouseEvent) => {
    if (!strummed.current) return;
    strummed.current = false;
    event.stopPropagation();
  };
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    const chord = chordOf(event.target);
    // A pending press strums on its own timer; otherwise this is the keyboard's context-menu key.
    if (chord && timer.current === null && !strummed.current) onStrum(chord);
  };

  return (
    <div
      role="group"
      aria-label="Chords"
      className="flex min-w-0 flex-1 gap-2 overflow-x-auto select-none [-webkit-touch-callout:none]"
      onPointerDown={onPointerDown}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onClickCapture={onClickCapture}
      onContextMenu={onContextMenu}
    >
      {chords.map((c) => (
        <Chip
          key={c.symbol}
          selected={picked === c.symbol}
          onClick={() => onPick(picked === c.symbol ? null : c.symbol)}
        >
          {c.symbol}
        </Chip>
      ))}
    </div>
  );
}

/** Jam mode (docs/PLAN.md section 9): the scale on the whole neck, its chords, and the controls. */
export function JamScreen() {
  useTitle('Jam');
  const jam = useJamStore((s) => s.jam);
  const update = useJamStore((s) => s.update);
  const audio = useAudio();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const tuning = TUNINGS[jam.tuning];

  // Db minor reads as C# minor: the same pitch, without Fb or Bbb.
  const root = spellRoot(jam.root, jam.scale);
  const chords = useMemo(() => scaleTriads(root, jam.scale), [root, jam.scale]);
  const chord = chords.find((c) => c.symbol === picked);
  const markers = useMemo(
    () => scaleMarkers({ ...jam, root }, tuning, chord?.notes),
    [jam, root, tuning, chord],
  );

  // A quick down-strum of the E-shape barre chord, after the load: a late strum still sounds.
  const strum = (c: DiatonicChord) =>
    void audio.init().then(() =>
      audio.playNotes(
        chordShape(c.root, c.quality, 6, tuning).map((n) => n.note),
        'arp',
        30,
      ),
    );
  const setScale = (scale: Jam['scale']) =>
    update({ scale, position: positionsFor(scale).includes(jam.position) ? jam.position : 'all' });
  const preset = PRESETS.find(
    (p) =>
      p.root === jam.root &&
      p.scale === jam.scale &&
      p.tuning === jam.tuning &&
      p.position === jam.position,
  );

  return (
    // No tab bar on Jam in landscape, so the bottom inset (the home indicator) is kept here.
    <main className="flex flex-col gap-1 px-3 pt-6 pb-[max(0.25rem,env(safe-area-inset-bottom))] phone-landscape:pt-0">
      <div className="flex items-baseline gap-3">
        <h1 className="text-title leading-tight phone-landscape:text-heading">Jam</h1>
        <p className="min-w-0 flex-1 truncate text-body text-muted">
          {root} {scaleName(jam.scale)} in {tuningName(jam.tuning)}
        </p>
      </div>
      <Fretboard
        tuning={tuning}
        fretRange={JAM_RANGE}
        markers={markers}
        labels={jam.labels}
        label="Scale map"
        interactive
      />
      <div className="flex items-center gap-2">
        <ChordStrip chords={chords} picked={picked} onPick={setPicked} onStrum={strum} />
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Controls
        </Button>
      </div>

      <Sheet open={open} title="Jam controls" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4 pt-2">
          <Choice
            title="Presets"
            options={PRESETS.map((p) => ({ value: p.name, name: p.name }))}
            value={preset?.name ?? ''}
            onChange={(name) => {
              const { root, scale, tuning: t, position } = PRESETS.find((p) => p.name === name)!;
              void update({ root, scale, tuning: t, position });
            }}
          />
          <Choice
            title="Root"
            options={JAM_ROOTS.map((r) => ({ value: r, name: r }))}
            value={jam.root}
            onChange={(root) => update({ root })}
          />
          <Choice
            title="Scale"
            options={SCALE_IDS.map((s) => ({ value: s, name: scaleName(s) }))}
            value={jam.scale}
            onChange={setScale}
          />
          <Choice
            title="Tuning"
            options={TUNING_IDS.map((t) => ({ value: t, name: tuningName(t) }))}
            value={jam.tuning}
            onChange={(t) => update({ tuning: t })}
          />
          <Choice
            title="Position"
            options={positionsFor(jam.scale).map((p) => ({ value: p, name: positionName(p) }))}
            value={jam.position}
            onChange={(position) => update({ position })}
          />
          <Choice
            title="Labels"
            options={[
              { value: 'names' as const, name: 'Note names' },
              { value: 'degrees' as const, name: 'Degrees' },
              { value: 'none' as const, name: 'None' },
            ]}
            value={jam.labels}
            onChange={(labels) => update({ labels })}
          />
        </div>
      </Sheet>
    </main>
  );
}
