import { useEffect, useReducer, useState, type ReactNode } from 'react';
import {
  SAMPLE_ATTRIBUTION,
  getAudioEngine,
  getSoundfontEngine,
  sharedAudioContext,
  type GuitarVoice,
} from '../audio';
import { SilentSwitchHint } from '../features/profile/SilentSwitchHint';
import {
  TUNINGS,
  TUNING_IDS,
  chordSymbol,
  formatNote,
  midi,
  noteFromMidi,
  openNote,
  parseNote,
  powerChordShape,
  stringCount,
  type Note,
  type PitchClass,
  type Tuning,
  type TuningId,
} from '../theory';
import { Button, Chip } from '../ui';

const TUNING_NAMES: Record<TuningId, string> = {
  standard: 'Standard',
  dropD: 'Drop D',
  facgce: 'FACGCE',
};

type Kit = 'MusyngKite' | 'FluidR3_GM';
/** A sampler voice, or a General MIDI soundfont from smplr. */
type Candidate = { name: string } & ({ voice: GuitarVoice } | { instrument: string; kit: Kit });
const CANDIDATES: Candidate[] = [
  { name: 'Electric samples', voice: 'clean' },
  { name: 'Crunch', voice: 'crunch' },
  { name: 'High gain', voice: 'highGain' },
  { name: 'Soundfont (MusyngKite)', instrument: 'electric_guitar_clean', kit: 'MusyngKite' },
  { name: 'Distortion (MusyngKite)', instrument: 'distortion_guitar', kit: 'MusyngKite' },
  { name: 'Overdrive (MusyngKite)', instrument: 'overdriven_guitar', kit: 'MusyngKite' },
  { name: 'Distortion (FluidR3)', instrument: 'distortion_guitar', kit: 'FluidR3_GM' },
  { name: 'Overdrive (FluidR3)', instrument: 'overdriven_guitar', kit: 'FluidR3_GM' },
];
const engineFor = (c: Candidate) =>
  'voice' in c ? getAudioEngine() : getSoundfontEngine(c.instrument, c.kit);

/** Power chords on the low strings in standard tuning, root, fifth and octave from src/theory. */
const POWER_CHORDS = (
  [
    ['E', 6],
    ['A', 5],
    ['D', 4],
  ] as [PitchClass, number][]
).map(([root, string]) => ({
  name: chordSymbol(root, '5'),
  notes: powerChordShape(root, string, TUNINGS.standard).map((n) => n.note),
}));

/** Open strings low to high, as src/theory gives them. */
function openStrings(tuning: Tuning): Note[] {
  const notes: Note[] = [];
  for (let string = stringCount(tuning); string >= 1; string--)
    notes.push(openNote(tuning, string));
  return notes;
}

/** Every semitone from E2 to E6, the range the app can ask for in standard tuning. */
const CHROMATIC: Note[] = Array.from(
  { length: midi(parseNote('E6')) - midi(parseNote('E2')) + 1 },
  (_, i) => noteFromMidi(midi(parseNote('E2')) + i),
);

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = `audio-group-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-heading">
        {title}
      </h2>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Re-renders when the engine changes state or the AudioContext starts or stops. */
function useAudioStatus(engine: ReturnType<typeof engineFor>) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const context = sharedAudioContext.current();
  useEffect(() => engine.subscribe(refresh), [engine]);
  useEffect(() => {
    if (!context) return;
    context.addEventListener('statechange', refresh);
    // It may have changed between the render and now.
    refresh();
    return () => context.removeEventListener('statechange', refresh);
  }, [context]);
  return context?.state ?? 'not started';
}

/**
 * `#/dev/audio`: the audition page (docs/PLAN.md section 6 and F4.4). Plays the open strings of
 * each tuning, power chords and a chromatic run on each candidate sound, to pick one by ear.
 */
export function DevAudio() {
  // The sampler is shared with the whole app, so start from the voice it already has.
  const [name, setName] = useState(
    () =>
      CANDIDATES.find((c) => 'voice' in c && c.voice === getAudioEngine().voice)?.name ??
      CANDIDATES[0]!.name,
  );
  const candidate = CANDIDATES.find((c) => c.name === name)!;
  const engine = engineFor(candidate);
  const contextState = useAudioStatus(engine);
  const choose = (c: Candidate) => {
    if ('voice' in c) getAudioEngine().setVoice(c.voice);
    setName(c.name);
  };

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-5 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-16 pl-[max(1rem,env(safe-area-inset-left))]">
      <h1 className="text-title leading-tight">Audio audition</h1>
      <p data-testid="audio-status" aria-live="polite" className="text-body text-muted">
        Audio: {contextState}. Sound: {engine.state}.
      </p>

      <Group title="Sound">
        {CANDIDATES.map((c) => (
          <Chip key={c.name} selected={c.name === name} onClick={() => choose(c)}>
            {c.name}
          </Chip>
        ))}
      </Group>

      <Group title="Power chords">
        {POWER_CHORDS.map((chord) => (
          <Chip key={chord.name} onClick={() => engine.playNotes(chord.notes, 'chord')}>
            {chord.name}
          </Chip>
        ))}
      </Group>

      {TUNING_IDS.map((id) => {
        const notes = openStrings(TUNINGS[id]);
        return (
          <Group key={id} title={TUNING_NAMES[id]}>
            {notes.map((note, i) => (
              <Chip key={i} onClick={() => engine.playNote(note)}>
                {formatNote(note)}
              </Chip>
            ))}
            <Chip onClick={() => engine.playNotes(notes, 'arp', 400)}>All six</Chip>
          </Group>
        );
      })}

      <Group title="Run">
        <Button onClick={() => engine.playNotes(CHROMATIC, 'arp', 250)}>Chromatic E2 to E6</Button>
        <Button
          variant="secondary"
          onClick={() => new Set(CANDIDATES.map(engineFor)).forEach((e) => e.stopAll())}
        >
          Stop
        </Button>
      </Group>

      <SilentSwitchHint />
      <p className="text-caption text-muted">
        {SAMPLE_ATTRIBUTION.text}{' '}
        <a
          className="inline-flex min-h-11 min-w-11 items-center underline"
          href={SAMPLE_ATTRIBUTION.repoUrl}
        >
          Source
        </a>{' '}
        <a
          className="inline-flex min-h-11 min-w-11 items-center underline"
          href={SAMPLE_ATTRIBUTION.licenseUrl}
        >
          License
        </a>
      </p>
    </main>
  );
}
