import { beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { render } from 'vitest-browser-react';
import '../index.css';
import { localDay } from '../engine';
import {
  KEYS,
  LocalStorageAdapter,
  configureStorage,
  defaultProgress,
  resetStores,
  useProgressStore,
} from '../storage';
import { MemoryStorage } from '../storage/memoryStorage';
import { FIXTURE_LESSON_ID, contentRegistry } from '../content';
import { LessonRoute } from './LessonRoute';

// docs/PLAN.md F7: `#/lesson/:lessonId` opens a lesson; leaving it goes back to Learn.

const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../audio', () => ({ useAudio: () => engine }));

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  configureStorage(new LocalStorageAdapter(storage));
  resetStores();
});

function Learn() {
  const { pathname } = useLocation();
  return <h1>{`Learn at ${pathname}`}</h1>;
}

const openAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/lesson/:lessonId" element={<LessonRoute />} />
        <Route path="/learn" element={<Learn />} />
      </Routes>
    </MemoryRouter>,
  );

it('opens the fixture lesson on its first card', async () => {
  const screen = await openAt(`/lesson/${FIXTURE_LESSON_ID}?seed=3`);
  await expect
    .element(screen.getByRole('heading', { level: 2, name: 'Seven letters' }))
    .toBeVisible();
});

it('sends an unknown lesson back to Learn', async () => {
  const screen = await openAt('/lesson/nope');
  await expect.element(screen.getByRole('heading', { name: 'Learn at /learn' })).toBeVisible();
});

it('a lesson id from Object.prototype is still unknown', async () => {
  const screen = await openAt('/lesson/toString');
  await expect.element(screen.getByRole('heading', { name: 'Learn at /learn' })).toBeVisible();
});

it('quitting goes back to Learn', async () => {
  const screen = await openAt(`/lesson/${FIXTURE_LESSON_ID}`);
  await screen.getByRole('button', { name: 'Quit lesson' }).click();
  await screen
    .getByRole('dialog', { name: 'Quit this lesson?' })
    .getByRole('button', { name: 'Quit', exact: true })
    .click();
  await expect.element(screen.getByRole('heading', { name: 'Learn at /learn' })).toBeVisible();
});

it('a lesson that fails to load offers to try again, or to go back', async () => {
  const load = vi.spyOn(contentRegistry, 'loadLesson');
  load.mockRejectedValueOnce(new Error('offline'));
  const screen = await openAt(`/lesson/${FIXTURE_LESSON_ID}?seed=3`);
  await expect
    .element(screen.getByRole('heading', { level: 2, name: "This lesson didn't load" }))
    .toBeVisible();
  // Back online: trying again opens it.
  await screen.getByRole('button', { name: 'Try again' }).click();
  await expect
    .element(screen.getByRole('heading', { level: 2, name: 'Seven letters' }))
    .toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);

  load.mockRejectedValueOnce(new Error('offline'));
  const again = await openAt(`/lesson/${FIXTURE_LESSON_ID}`);
  await again.getByRole('button', { name: 'Back to Learn' }).click();
  await expect.element(again.getByRole('heading', { name: 'Learn at /learn' })).toBeVisible();
  load.mockRestore();
});

// F10.2: the route tells the player which unit the lesson is in, so finishing the unit's last lesson
// gets the unit celebration. The lesson is a one-question stand-in under the real last lesson's id.
it("finishing a unit's last lesson through the route celebrates the unit", async () => {
  const unit = contentRegistry.units[0]!;
  const lastId = unit.lessonIds.at(-1)!;
  vi.spyOn(contentRegistry, 'loadLesson').mockResolvedValue({
    id: lastId,
    unitId: unit.id,
    order: unit.lessonIds.length,
    title: 'Last lesson',
    goals: ['Finish the unit'],
    xp: 10,
    srsTags: [],
    quiz: [
      {
        type: 'static',
        question: { kind: 'multipleChoice', prompt: 'Ready?', options: ['yes', 'no'], answer: 0 },
      },
    ],
    cards: [{ title: 'Only card', Body: () => <p>Body</p> }],
  });
  useProgressStore.setState({
    progress: {
      ...defaultProgress(),
      completedLessons: Object.fromEntries(
        unit.lessonIds
          .slice(0, -1)
          .map((id) => [id, { firstAt: 'x', bestAccuracy: 1, timesDone: 1 }]),
      ),
    },
  });
  const screen = await openAt(`/lesson/${lastId}`);
  await screen.getByRole('button', { name: 'Start quiz' }).click();
  await screen.getByRole('radio', { name: 'yes', exact: true }).click();
  await screen.getByRole('button', { name: 'Check' }).click();
  await screen.getByRole('button', { name: 'Continue' }).click();
  await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
  await expect.element(screen.getByText('Unit complete')).toBeVisible();
  expect(
    screen.container.querySelector('[data-testid="confetti"]')?.getAttribute('data-size'),
  ).toBe('big');
});

// F12.3: the refill round draws from SRS. The route loads the saved items with the lesson.
it("the refill round asks the player's strongest SRS items first", async () => {
  const at = new Date().toISOString();
  storage.setItem(
    KEYS.srs,
    JSON.stringify([
      {
        id: 'key:G:IV',
        kind: 'keyChord',
        box: 4,
        due: at,
        seen: 5,
        correct: 5,
        lastAt: at,
        updatedAt: at,
      },
    ]),
  );
  vi.spyOn(contentRegistry, 'loadLesson').mockResolvedValue({
    id: FIXTURE_LESSON_ID,
    unitId: 'u1',
    order: 1,
    title: 'One question',
    goals: ['Lose a heart'],
    xp: 10,
    srsTags: [],
    quiz: [
      {
        type: 'static',
        question: { kind: 'multipleChoice', prompt: 'Ready?', options: ['yes', 'no'], answer: 0 },
      },
    ],
    cards: [],
  });
  useProgressStore.setState({
    progress: {
      ...defaultProgress(),
      hearts: { current: 1, max: 5, lastRefillDay: localDay(new Date()) },
    },
  });
  const screen = await openAt(`/lesson/${FIXTURE_LESSON_ID}?seed=3`);
  await screen.getByRole('radio', { name: 'no', exact: true }).click();
  await screen.getByRole('button', { name: 'Check' }).click();
  await screen.getByRole('button', { name: 'Continue' }).click();
  await screen.getByRole('button', { name: 'Start refill round' }).click();
  await expect.element(screen.getByRole('heading', { level: 2, name: /G major/ })).toBeVisible();
});

it('F16.7: the loading text shows only after 150 ms', async () => {
  // A lesson that never finishes loading.
  vi.spyOn(contentRegistry, 'loadLesson').mockReturnValue(new Promise(() => {}));
  const screen = await openAt(`/lesson/${FIXTURE_LESSON_ID}?seed=3`);
  expect(screen.getByText('Loading the lesson…').query()).toBeNull();
  await new Promise((r) => setTimeout(r, 100));
  expect(screen.getByText('Loading the lesson…').query()).toBeNull();
  await expect.element(screen.getByText('Loading the lesson…')).toBeVisible();
  vi.restoreAllMocks();
});
