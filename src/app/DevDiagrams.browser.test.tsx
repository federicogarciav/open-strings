import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { MDX_COMPONENTS } from '../content';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { DevDiagrams } from './DevDiagrams';

// docs/PLAN.md F8.2: the #/dev/diagrams gallery shows every lesson diagram.

vi.mock('../audio', () => ({
  useAudio: () => ({
    init: async () => {},
    playNote: () => {},
    playNotes: () => {},
    stopAll: () => {},
    ready: true,
  }),
}));

it('shows every diagram a lesson can use, each drawn without an error', async () => {
  const screen = await render(<DevDiagrams />);
  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Diagram gallery' }))
    .toBeVisible();
  const names = Object.keys(MDX_COMPONENTS).filter((n) => n !== 'Card');
  for (const name of names) {
    await expect
      .element(screen.getByRole('heading', { level: 2, name: `<${name}>` }))
      .toBeVisible();
  }
  expect(screen.container.querySelectorAll('[data-diagram-error]')).toHaveLength(0);
});

it('keeps its buttons at full tap size', async () => {
  const screen = await render(<DevDiagrams />);
  await expect.element(screen.getByRole('heading', { level: 1 })).toBeVisible();
  expect(countTapTargets(screen.container)).toBeGreaterThan(0);
  expect(smallTapTargets(screen.container)).toEqual([]);
});
