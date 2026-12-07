import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { MemoryRouter, useLocation } from 'react-router';
import '../index.css';
import { resetStores, useSettingsStore } from '../storage';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { DevQuiz } from './DevQuiz';

// Audio is mocked at our own AudioEngine interface (docs/PLAN.md section 10).
vi.mock('../audio', () => ({
  useAudio: () => ({
    init: async () => {},
    playNote: () => {},
    playNotes: () => {},
    stopAll: () => {},
    ready: true,
  }),
}));

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/dev/quiz${search}`]}>
      <DevQuiz />
      <Search />
    </MemoryRouter>,
  );

const json = (text: string) => JSON.parse(text) as { type: string; prompt: string; id: string };

afterEach(() => resetStores());

it('shows a question from the URL with its JSON', async () => {
  const screen = await renderAt('?gen=enharmonic&seed=2&d=1');
  const q = json(screen.getByTestId('question-json').element().textContent!);
  expect(q.type).toBe('multipleChoice');
  await expect.element(screen.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'enharmonic', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(screen.getByRole('button', { name: 'Level 1' }))
    .toHaveAttribute('aria-pressed', 'true');
});

it('starts from the saved tuning when the URL has none', async () => {
  await useSettingsStore.getState().update({ tuning: 'dropD' });
  const screen = await renderAt(
    '?gen=nameNote&params=%7B%22strings%22%3A%5B6%5D%2C%22frets%22%3A%5B0%2C0%5D%7D',
  );
  await expect
    .element(screen.getByRole('button', { name: 'Drop D' }))
    .toHaveAttribute('aria-pressed', 'true');
  expect(json(screen.getByTestId('question-json').element().textContent!).id).toContain(':dropD:');
});

it('switching generator drops the old params', async () => {
  const screen = await renderAt('?gen=findNote&params=%7B%22strings%22%3A%5B6%5D%7D');
  await screen.getByRole('button', { name: 'spellChord', exact: true }).click();
  const search = () => new URLSearchParams(screen.getByTestId('search').element().textContent!);
  await expect.poll(() => search().get('gen')).toBe('spellChord');
  expect(search().has('params')).toBe(false);
  await expect.element(screen.getByLabelText('Params (JSON)')).toHaveValue('{}');
});

it('applies params, changes tuning, difficulty and seed, and regenerates', async () => {
  const screen = await renderAt('?gen=findNote&seed=1');
  const search = () => new URLSearchParams(screen.getByTestId('search').element().textContent!);
  await screen.getByLabelText('Params (JSON)').fill('{"strings":[6],"frets":[0,0]}');
  await screen.getByRole('button', { name: 'Apply params' }).click();
  await expect
    .element(screen.getByRole('heading', { level: 2, name: /^Tap every [EDF] on string 6/ }))
    .toBeVisible();
  await screen.getByRole('button', { name: 'FACGCE' }).click();
  await expect
    .element(screen.getByRole('heading', { level: 2, name: 'Tap every F on string 6, frets 0–0.' }))
    .toBeVisible();
  await screen.getByRole('button', { name: 'Level 4' }).click();
  await expect.poll(() => search().get('d')).toBe('4');
  await screen.getByLabelText('Seed').fill('9');
  await expect.poll(() => search().get('seed')).toBe('9');
  await screen.getByRole('button', { name: 'Regenerate' }).click();
  await expect.poll(() => search().get('seed')).toBe('10');
});

it('answers, reports the result, and Continue moves to the next seed', async () => {
  const screen = await renderAt(
    '?gen=multipleChoice&seed=4&params=' +
      encodeURIComponent(JSON.stringify({ prompt: 'Pick yes', options: ['yes', 'no'], answer: 0 })),
  );
  await expect.element(screen.getByTestId('answer-readout')).toHaveTextContent('Not answered yet.');
  await screen.getByRole('radio', { name: 'no', exact: true }).click();
  await screen.getByRole('button', { name: 'Check' }).click();
  await expect.element(screen.getByTestId('answer-readout')).toHaveTextContent('Answered: wrong.');
  await screen.getByRole('button', { name: 'Continue' }).click();
  await expect.element(screen.getByTestId('answer-readout')).toHaveTextContent('Not answered yet.');
  // The readout and the URL update from the same click, but the router can commit the new seed a
  // moment later, so wait for it as the regenerate test above does.
  const seed = () =>
    new URLSearchParams(screen.getByTestId('search').element().textContent!).get('seed');
  await expect.poll(seed).toBe('5');
  await screen.getByRole('radio', { name: 'yes', exact: true }).click();
  await screen.getByRole('button', { name: 'Check' }).click();
  await expect.element(screen.getByTestId('answer-readout')).toHaveTextContent('Answered: right.');
});

it.each([
  ['broken JSON', 'not json', 'Params are not valid JSON.'],
  ['a JSON array', '[1]', 'Params must be a JSON object, like {"strings": [6]}.'],
])('explains %s instead of showing a question', async (_, text, message) => {
  const screen = await renderAt(`?gen=findNote&params=${encodeURIComponent(text)}`);
  await expect.element(screen.getByRole('alert')).toHaveTextContent(message);
  expect(screen.container.querySelector('[data-testid="question-json"]')).toBeNull();
});

it('explains params the generator refuses', async () => {
  const screen = await renderAt(`?gen=findNote&params=${encodeURIComponent('{"strings":[9]}')}`);
  await expect.element(screen.getByRole('alert')).toBeVisible();
});

it('explains refused params one field per line, in words', async () => {
  const screen = await renderAt('?gen=multipleChoice');
  const text = screen.getByRole('alert').element().textContent!;
  expect(text).toContain('prompt: Invalid input: expected string, received undefined');
  expect(text).toContain('options: Invalid input: expected array, received undefined');
  // No raw issue JSON, and nothing cut off.
  expect(text).not.toContain('"code"');
  expect(text).toMatch(/undefined$/);
});

it("shows the generator's own reason when the window has no question", async () => {
  const params = { intervals: ['P8'], strings: [1], frets: [0, 5] };
  const screen = await renderAt(
    `?gen=buildInterval&params=${encodeURIComponent(JSON.stringify(params))}`,
  );
  await expect.element(screen.getByRole('alert')).toHaveTextContent('No interval fits this window');
});

it('picking multipleChoice fills in example params that work', async () => {
  const screen = await renderAt('?gen=findNote&seed=1');
  await screen.getByRole('button', { name: 'multipleChoice', exact: true }).click();
  const shown = () => json(screen.getByTestId('question-json').element().textContent!);
  await expect.poll(() => shown().type).toBe('multipleChoice');
  const q = shown();
  await expect.element(screen.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();
  const draft = JSON.parse(
    (screen.getByLabelText('Params (JSON)').element() as HTMLTextAreaElement).value,
  ) as { prompt: string };
  expect(draft.prompt).toBe(q.prompt);
  const search = new URLSearchParams(screen.getByTestId('search').element().textContent!);
  expect(JSON.parse(search.get('params')!)).toEqual(draft);
});

it('keeps every control at 44 px', async () => {
  const screen = await renderAt('?gen=spellScale&seed=1');
  expect(countTapTargets(screen.container)).toBeGreaterThan(20);
  expect(smallTapTargets(screen.container)).toEqual([]);
});
