import { useId, type ReactNode } from 'react';
import { OVERDRIVE_ATTRIBUTION, SAMPLE_ATTRIBUTION } from '../../audio';
import { reachGoal } from '../../engine';
import {
  DAILY_GOALS,
  currentStorage,
  useProgressStore,
  useSettingsStore,
  type DailyGoal,
  type Settings,
} from '../../storage';
import { TUNINGS, TUNING_IDS } from '../../theory';
import { Chip, Switch } from '../../ui';
import { SilentSwitchHint } from './SilentSwitchHint';

type Option<T> = { value: T; name: string };

const LABELS: Option<Settings['labels']>[] = [
  { value: 'names', name: 'Note names' },
  { value: 'degrees', name: 'Degrees' },
  { value: 'none', name: 'None' },
];
const SOUNDS: Option<Settings['guitarSound']>[] = [
  { value: 'clean', name: 'Clean' },
  { value: 'overdrive', name: 'Overdrive' },
  { value: 'highGain', name: 'High gain' },
];
const ACCIDENTALS: Option<Settings['accidentals']>[] = [
  { value: 'auto', name: 'Auto' },
  { value: 'sharps', name: 'Sharps' },
  { value: 'flats', name: 'Flats' },
];
const FRET_COUNTS: Settings['fretCount'][] = [12, 15, 22, 24];

/** A labelled row of chips; exactly one is selected. */
export function Choice<T extends string | number>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-body font-semibold font-sans! tracking-normal!">
        {title}
      </h3>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip
            key={option.value}
            selected={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.name}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function Credit({ text, links }: { text: string; links: [string, string][] }) {
  return (
    <div className="text-caption text-muted">
      <p>{text}</p>
      <p className="flex gap-4">
        {links.map(([name, href]) => (
          <a
            key={name}
            className="inline-flex min-h-11 min-w-11 items-center underline"
            href={href}
          >
            {name}
          </a>
        ))}
      </p>
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 border-t border-border pt-4">{children}</div>;
}

/** Profile > Settings (docs/PLAN.md F5.3): every Settings field plus the daily goal. */
export function SettingsPanel() {
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const dailyGoal = useProgressStore((s) => s.progress.dailyGoalXp);
  const updateProgress = useProgressStore((s) => s.update);
  const set = (patch: Partial<Settings>) => void update(patch);
  // A goal lowered below today's XP is reached at once: count today for the streak (F10.1), as the
  // goal ring on Learn will show it reached.
  const setGoal = (goal: DailyGoal) => {
    const { progress } = useProgressStore.getState();
    const { streak } = reachGoal(
      { ...progress, dailyGoalXp: goal },
      currentStorage().clock(),
    ).progress;
    void updateProgress({ dailyGoalXp: goal, streak });
  };
  const volumeId = useId();

  return (
    <div className="flex flex-col gap-4">
      <Choice
        title="Daily goal"
        options={DAILY_GOALS.map((goal) => ({ value: goal, name: `${goal} XP` }))}
        value={dailyGoal}
        onChange={setGoal}
      />
      <Divider>
        <Choice
          title="Tuning"
          options={TUNING_IDS.map((id) => ({ value: id, name: TUNINGS[id].name }))}
          value={settings.tuning}
          onChange={(tuning) => set({ tuning })}
        />
        <Choice
          title="Fretboard labels"
          options={LABELS}
          value={settings.labels}
          onChange={(labels) => set({ labels })}
        />
        <Choice
          title="Sharps or flats"
          options={ACCIDENTALS}
          value={settings.accidentals}
          onChange={(accidentals) => set({ accidentals })}
        />
        <Choice
          title="Frets on your guitar"
          options={FRET_COUNTS.map((count) => ({ value: count, name: String(count) }))}
          value={settings.fretCount}
          onChange={(fretCount) => set({ fretCount })}
        />
      </Divider>
      <Divider>
        <Switch label="Sound" checked={settings.sound} onChange={(sound) => set({ sound })} />
        <Choice
          title="Guitar sound"
          options={SOUNDS}
          value={settings.guitarSound}
          onChange={(guitarSound) => set({ guitarSound })}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={volumeId} className="text-body font-semibold">
            Volume
          </label>
          <input
            id={volumeId}
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(settings.volume * 100)}
            onChange={(event) => set({ volume: Number(event.target.value) / 100 })}
            className="h-11 w-full accent-text"
          />
        </div>
        <SilentSwitchHint />
        <Credit
          text={SAMPLE_ATTRIBUTION.text}
          links={[
            ['Source', SAMPLE_ATTRIBUTION.repoUrl],
            ['License', SAMPLE_ATTRIBUTION.licenseUrl],
          ]}
        />
        <Credit
          text={OVERDRIVE_ATTRIBUTION.text}
          links={[
            ['Source', OVERDRIVE_ATTRIBUTION.sourceUrl],
            ['License', OVERDRIVE_ATTRIBUTION.licenseUrl],
          ]}
        />
      </Divider>
      <Divider>
        <Switch
          label="Reduce motion"
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => set({ reduceMotion })}
        />
      </Divider>
    </div>
  );
}
