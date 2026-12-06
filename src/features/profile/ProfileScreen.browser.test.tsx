import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../index.css';
import { ProfileScreen } from './ProfileScreen';

it('has a settings section with the iPhone silent switch hint', async () => {
  const screen = await render(<ProfileScreen />);
  const settings = screen.getByRole('region', { name: 'Settings' });
  await expect.element(settings).toBeVisible();
  const hint = settings.getByText(/silent switch/i);
  await expect.element(hint).toBeVisible();
  expect(hint.element().textContent).toMatch(/iPhone.*silent switch.*mutes/i);
});
