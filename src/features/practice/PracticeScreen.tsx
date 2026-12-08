import { useId, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { contentRegistry } from '../../content';
import {
  dueCount,
  levelTuning,
  reviewItems,
  type Difficulty,
  type PracticeLength,
} from '../../engine';
import { currentStorage, useProgressStore, useSettingsStore } from '../../storage';
import type { TuningId } from '../../theory';
import { Button, LockIcon, Sheet } from '../../ui';
import { FOCUS_RING } from '../../ui/Button';
import { drillLocks, type DrillLock } from './locks';
import { TuningBadge, tuningShortName } from './TuningBadge';
import { useSrsItems } from './useSrsItems';

const LEVELS = 5;

/**
 * The review card at the top of the tab (docs/PLAN.md F12.3): how many SRS items are due, and a
 * button to review them. With nothing due it still reviews the weakest items; before any lesson
 * has made an item it says where they come from.
 */
function ReviewCard({ tuning, seed }: { tuning: TuningId; seed: string | null }) {
  const navigate = useNavigate();
  const titleId = useId();
  const items = useSrsItems();
  const now = currentStorage().clock();
  const due = items ? dueCount(items, tuning, now) : 0;
  const canReview = items !== null && reviewItems(items, tuning, now, 1).length > 0;
  const start = () => navigate(seed === null ? '/review' : `/review?seed=${seed}`);
  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 flex flex-col gap-3 rounded-ui border border-border bg-surface p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={titleId} className="font-display text-heading leading-snug">
          Review
        </h2>
        {canReview && (
          <span
            className={`text-caption font-semibold ${due > 0 ? 'text-gold-text' : 'text-muted'}`}
          >
            {due > 0 ? `${due} due` : 'Nothing due'}
          </span>
        )}
      </div>
      <p className="text-body text-muted">
        {!canReview
          ? 'Facts from your lessons come back here when it is time to go over them.'
          : due > 0
            ? 'Notes and facts from your lessons, just as you start to forget them.'
            : 'Go over the ones you miss most, up to 15.'}
      </p>
      <Button block disabled={!canReview} onClick={start}>
        Start review
      </Button>
    </section>
  );
}

function DrillCard({ lock, onOpen }: { lock: DrillLock; onOpen: () => void }) {
  const { drill, open } = lock;
  const first = drill.levels[0]!;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-h-16 w-full items-center gap-3 rounded-ui border border-border bg-surface p-4 text-left transition-colors duration-150 ease-out active:bg-surface-2 ${FOCUS_RING}`}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-display text-heading leading-snug">{drill.title}</span>
          <span className="text-body text-muted">{drill.summary}</span>
          <span
            className={`text-caption font-semibold ${open > 0 ? 'text-gold-text' : 'text-muted'}`}
          >
            {open > 0
              ? `${open} of ${LEVELS} levels open`
              : `Locked · finish lesson ${first.unlockedBy}`}
          </span>
        </span>
        {open === 0 && <LockIcon size={18} className="shrink-0 text-muted" />}
      </button>
    </li>
  );
}

/** A radio drawn as a tappable row: the input covers it, so the whole row is the target. */
function RadioRow({
  name,
  checked,
  disabled = false,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`relative flex min-h-12 flex-1 flex-col justify-center rounded-ui border px-4 py-2 text-body has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-text ${
        disabled
          ? 'border-border bg-surface-2 text-muted'
          : checked
            ? 'border-text bg-text text-on-primary'
            : 'border-border bg-surface text-text'
      }`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      />
      {children}
    </label>
  );
}

function LevelSheet({
  lock,
  seed,
  onClose,
}: {
  lock: DrillLock | null;
  seed: string | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const current = useSettingsStore((s) => s.settings.tuning);
  const name = useId();
  const [picked, setPicked] = useState<{ drill: string; level: Difficulty } | null>(null);
  const [length, setLength] = useState<PracticeLength>('set');
  // The level the sheet starts on is the highest one open, until the player picks another.
  const level = lock && picked?.drill === lock.drill.id ? picked.level : (lock?.highest ?? null);
  const shown = lock && level ? lock.drill.levels[level - 1]! : null;

  const start = () => {
    if (!lock || !level) return;
    const query = new URLSearchParams({ length });
    if (seed !== null) query.set('seed', seed);
    navigate(`/practice/${lock.drill.id}/${level}?${query.toString()}`);
  };

  return (
    <Sheet open={lock !== null} title={lock?.drill.title ?? ''} onClose={onClose}>
      {lock && (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-2 text-body font-semibold">Level</legend>
            {lock.drill.levels.map((l, i) => {
              const state = lock.levels[i]!;
              return (
                <RadioRow
                  key={l.level}
                  name={`${name}-level`}
                  checked={level === l.level}
                  disabled={!state.unlocked}
                  onChange={() => setPicked({ drill: lock.drill.id, level: l.level })}
                >
                  <span className="font-semibold">{`Level ${l.level}`}</span>
                  <span>{l.label}</span>
                  {l.tuning && (
                    <span className="text-caption">{`Plays in ${tuningShortName(l.tuning)}`}</span>
                  )}
                  {!state.unlocked && (
                    <span className="text-caption">{`Finish lesson ${state.unlockedBy} to open it.`}</span>
                  )}
                </RadioRow>
              );
            })}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-2 text-body font-semibold">Length</legend>
            <div className="flex gap-2">
              <RadioRow
                name={`${name}-length`}
                checked={length === 'set'}
                onChange={() => setLength('set')}
              >
                20 questions
              </RadioRow>
              <RadioRow
                name={`${name}-length`}
                checked={length === 'endless'}
                onChange={() => setLength('endless')}
              >
                Endless
              </RadioRow>
            </div>
          </fieldset>
          <div className="flex items-center justify-between gap-2">
            <span className="text-body text-muted">No hearts. 1 XP for each right answer.</span>
            <TuningBadge tuning={shown ? levelTuning(shown, current) : current} />
          </div>
          {/* Pinned to the bottom of the sheet, so the picked level starts with one tap (section
              7). Its padding takes the place of the panel's, which it overlaps when stuck. */}
          <div className="sticky bottom-0 -mx-4 mb-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] border-t border-border bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button block disabled={!shown} onClick={start}>
              Start
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/**
 * The Practice tab (docs/PLAN.md F11.2): a card per drill, and a sheet to pick the level, a set
 * of 20 or endless, and start. Levels open as their lessons are done (F11.1). `?seed=` is handed
 * to the run so e2e tests know its questions.
 */
export function PracticeScreen() {
  const progress = useProgressStore((s) => s.progress);
  const tuning = useSettingsStore((s) => s.settings.tuning);
  const [query] = useSearchParams();
  const locks = useMemo(() => drillLocks(progress, contentRegistry), [progress]);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = locks.find((l) => l.drill.id === openId) ?? null;

  return (
    <main className="flex flex-col gap-2 px-5 pt-8 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <p className="text-caption font-semibold tracking-[0.12em] text-gold-text uppercase">
            Open Strings
          </p>
          <h1 className="text-title leading-tight">Practice</h1>
        </div>
        <TuningBadge tuning={tuning} />
      </div>
      <p className="text-body text-muted">
        Free drills on what you have learned. Levels open as you finish lessons.
      </p>
      <ReviewCard tuning={tuning} seed={query.get('seed')} />
      <ul className="mt-4 flex flex-col gap-3 landscape:grid landscape:grid-cols-2">
        {locks.map((lock) => (
          <DrillCard key={lock.drill.id} lock={lock} onOpen={() => setOpenId(lock.drill.id)} />
        ))}
      </ul>
      <LevelSheet lock={open} seed={query.get('seed')} onClose={() => setOpenId(null)} />
    </main>
  );
}
