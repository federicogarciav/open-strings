import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { countTapTargets, smallTapTargets } from './tapTargets';

// The helper backs every 44 px assertion, so it must catch a target that is too small.
it('reports a visible control under 44x44 and ignores hidden ones', async () => {
  const screen = await render(
    <div>
      <button type="button" style={{ width: 30, height: 30 }}>
        Tiny
      </button>
      <button type="button" aria-label="Wide but short" style={{ width: 100, height: 20 }} />
      <button type="button" style={{ width: 44, height: 44 }}>
        OK
      </button>
      <button type="button" style={{ display: 'none' }}>
        Hidden
      </button>
    </div>,
  );
  expect(countTapTargets(screen.container)).toBe(3);
  expect(smallTapTargets(screen.container)).toEqual([
    'button "Tiny" is 30x30',
    'button "Wide but short" is 100x20',
  ]);
});
