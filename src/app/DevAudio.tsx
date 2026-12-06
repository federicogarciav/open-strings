import { useEffect, useReducer, useState, type ReactNode } from 'react';
import {
  SAMPLE_ATTRIBUTION,
  getAudioEngine,
  getSoundfontEngine,
  sharedAudioContext,
} from '../audio';
import { SilentSwitchHint } from '../features/profile/SilentSwitchHint';
import {
  TUNINGS,
  TUNING_IDS,
  formatNote,
  midi,
  noteFromMidi,
  openNote,
  parseNote,
  stringCount,
  type Note,
  type Tuning,
  type TuningId,
} from '../theory';
import { Button, Chip } from '../ui';

const TUNING_NAMES: Record<TuningId, string> = {
  standard: 'Standard',
  dropD: 'Drop D',
  facgce: 'FACGCE',
};

type Candidate = 'samples' | 'soundfont';
const CANDIDATES: { id: Candidate; name: string }[] = [
  { id: 'samples', name: 'Electric samples' },
  { id: 'soundfont', name: 'Soundfont (MusyngKite)' },
];
const engineFor = (c: Candidate) => (c === 'samples' ? getAudioEngine() : getSoundfontEngine());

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

/** Re-renders when either engine changes state or the AudioContext starts or stops. */
function useAudioStatus() {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const context = sharedAudioContext.current();
  useEffect(() => {
    const stops = [getAudioEngine(), getSoundfontEngine()].map((e) => e.subscribe(refresh));
    return () => stops.forEach((stop) => stop());
  }, []);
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
 * `#/dev/audio`: the audition page (docs/PLAN.md section 6). Plays the open strings of each tuning
 * and a chromatic run, on the self-hosted samples or the smplr soundfont, to pick the sound.
 */
export function DevAudio() {
  const [candidate, setCandidate] = useState<Candidate>('samples');
  const contextState = useAudioStatus();
  const engine = engineFor(candidate);

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-5 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-16 pl-[max(1rem,env(safe-area-inset-left))]">
      <h1 className="text-title leading-tight">Audio audition</h1>
      <p data-testid="audio-status" aria-live="polite" className="text-body text-muted">
        Audio: {contextState}. Sound: {engine.state}.
      </p>

      <Group title="Sound">
        {CANDIDATES.map((c) => (
          <Chip key={c.id} selected={c.id === candidate} onClick={() => setCandidate(c.id)}>
            {c.name}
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
          onClick={() => {
            getAudioEngine().stopAll();
            getSoundfontEngine().stopAll();
          }}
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
