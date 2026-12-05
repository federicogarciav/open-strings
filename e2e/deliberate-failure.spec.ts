import { expect, test } from '@playwright/test';

// F0.4: pushed on purpose to prove a failing test blocks the deploy. Reverted in the next commit.
test('deliberate failure', () => {
  expect('deploy').toBe('blocked');
});
