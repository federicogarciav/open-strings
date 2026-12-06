import { useId, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import {
  DIFFICULTIES,
  GENERATOR_IDS,
  createRng,
  generateQuestion,
  type Difficulty,
  type GeneratorId,
  type Question,
} from '../engine';
import { QuestionView } from '../quiz';
import { useSettingsStore } from '../storage';
import { TUNINGS, TUNING_IDS, type TuningId } from '../theory';
import { Button, Chip } from '../ui';

const TUNING_NAMES: Record<TuningId, string> = {
  standard: 'Standard',
  dropD: 'Drop D',
  facgce: 'FACGCE',
};

function pickOne<T extends string>(value: string | null, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function Controls({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-heading">
        {title}
      </h2>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

type Outcome = { question: Question; error?: undefined } | { question?: undefined; error: string };

/** The params text as an object, or an error to show. */
function parseParams(text: string): Record<string, unknown> | string {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return 'Params must be a JSON object, like {"strings": [6]}.';
    }
    return value as Record<string, unknown>;
  } catch {
    return 'Params are not valid JSON.';
  }
}

/** A refusal in words: one line per bad param for a schema error, else the generator's message. */
function errorText(e: unknown): string {
  if (e instanceof z.ZodError) {
    return e.issues
      .map((issue) => `${issue.path.map(String).join('.') || 'params'}: ${issue.message}`)
      .join('\n');
  }
  return e instanceof Error ? e.message : String(e);
}

/**
 * Generators with no difficulty defaults (multipleChoice is written in lesson content), so picking
 * one starts from params that work.
 */
const EXAMPLE_PARAMS: Partial<Record<GeneratorId, Record<string, unknown>>> = {
  multipleChoice: {
    prompt: 'How many letters are in the musical alphabet?',
    options: ['7', '12', '5'],
    answer: 0,
  },
};

/**
 * `#/dev/quiz`: any generator with any params, seed, tuning and difficulty, answered for real.
 * The state lives in the URL query (gen, params, seed, tuning, d) so tests can open any question.
 * Not in the tab bar: only reachable by URL.
 */
export function DevQuiz() {
  const [query, setQuery] = useSearchParams();
  const savedTuning = useSettingsStore((s) => s.settings.tuning);
  const gen = pickOne<GeneratorId>(query.get('gen'), GENERATOR_IDS, 'findNote');
  const tuningId = pickOne(query.get('tuning'), TUNING_IDS, savedTuning);
  const difficulty = Number(pickOne(query.get('d'), DIFFICULTIES.map(String), '1')) as Difficulty;
  const seed = Number.parseInt(query.get('seed') ?? '', 10) || 1;
  const paramsText = query.get('params') ?? '{}';
  const [draft, setDraft] = useState(paramsText);
  const [lastAnswer, setLastAnswer] = useState('Not answered yet.');
  const paramsId = useId();
  const seedId = useId();

  const set = (changes: Record<string, string | null>) =>
    setQuery(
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

  const outcome = useMemo((): Outcome => {
    const params = parseParams(paramsText);
    if (typeof params === 'string') return { error: params };
    try {
      return {
        question: generateQuestion(gen, params, TUNINGS[tuningId], createRng(seed), difficulty),
      };
    } catch (e) {
      return { error: errorText(e) };
    }
  }, [gen, paramsText, tuningId, seed, difficulty]);

  const regenerate = () => set({ seed: String(seed + 1) });

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 landscape:max-w-5xl pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-4 pl-[max(1rem,env(safe-area-inset-left))]">
      <h1 className="text-title leading-tight">Quiz playground</h1>

      <Controls title="Generator">
        {GENERATOR_IDS.map((id) => (
          <Chip
            key={id}
            selected={id === gen}
            // Params belong to one generator: a new one starts from its difficulty defaults, or
            // from an example when it has none.
            onClick={() => {
              const example = EXAMPLE_PARAMS[id];
              const params = example ? JSON.stringify(example) : null;
              setDraft(params ?? '{}');
              set({ gen: id, params });
            }}
          >
            {id}
          </Chip>
        ))}
      </Controls>
      <Controls title="Tuning">
        {TUNING_IDS.map((id) => (
          <Chip key={id} selected={id === tuningId} onClick={() => set({ tuning: id })}>
            {TUNING_NAMES[id]}
          </Chip>
        ))}
      </Controls>
      <Controls title="Difficulty">
        {DIFFICULTIES.map((d) => (
          <Chip key={d} selected={d === difficulty} onClick={() => set({ d: String(d) })}>
            {`Level ${d}`}
          </Chip>
        ))}
      </Controls>

      <div className="flex flex-col gap-2">
        <label htmlFor={paramsId} className="text-heading font-display">
          Params (JSON)
        </label>
        <textarea
          id={paramsId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          spellCheck={false}
          className="min-h-11 rounded-ui border border-border bg-surface-2 p-3 font-mono text-body"
        />
        <div className="flex flex-wrap items-end gap-2">
          <Button variant="secondary" onClick={() => set({ params: draft.trim() || '{}' })}>
            Apply params
          </Button>
          <div className="flex flex-col gap-1">
            <label htmlFor={seedId} className="text-caption text-muted">
              Seed
            </label>
            <input
              id={seedId}
              type="number"
              inputMode="numeric"
              value={seed}
              onChange={(e) => set({ seed: e.target.value || '1' })}
              className="min-h-11 w-24 rounded-ui border border-border bg-surface-2 px-3 text-body tabular-nums"
            />
          </div>
          <Button variant="secondary" onClick={regenerate}>
            Regenerate
          </Button>
        </div>
      </div>

      {outcome.error !== undefined ? (
        <p
          role="alert"
          className="rounded-ui border border-error bg-surface p-3 text-body whitespace-pre-line text-error"
        >
          {outcome.error}
        </p>
      ) : (
        <>
          <p data-testid="answer-readout" aria-live="polite" className="text-body text-muted">
            {lastAnswer}
          </p>
          <details className="rounded-ui border border-border bg-surface">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-body font-medium">
              Question JSON
            </summary>
            <pre
              data-testid="question-json"
              className="overflow-x-auto px-3 pb-3 text-caption whitespace-pre-wrap"
            >
              {JSON.stringify(outcome.question, null, 2)}
            </pre>
          </details>
          <div className="-mx-4">
            <QuestionView
              question={outcome.question}
              onAnswered={({ correct }) =>
                setLastAnswer(correct ? 'Answered: right.' : 'Answered: wrong.')
              }
              onContinue={() => {
                setLastAnswer('Not answered yet.');
                regenerate();
              }}
            />
          </div>
        </>
      )}
    </main>
  );
}
