import { beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { render } from 'vitest-browser-react';
import '../index.css';
import { LocalStorageAdapter, configureStorage, resetStores } from '../storage';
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

beforeEach(() => {
  configureStorage(new LocalStorageAdapter(new MemoryStorage()));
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
