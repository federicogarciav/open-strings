import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { renderHook } from 'vitest-browser-react';
import { useOrientation } from './useOrientation';

afterEach(async () => {
  await page.viewport(390, 844);
});

it('reports portrait at 390x844', async () => {
  const { result } = await renderHook(() => useOrientation());
  expect(result.current).toBe('portrait');
});

it('reports landscape at 844x390', async () => {
  await page.viewport(844, 390);
  const { result } = await renderHook(() => useOrientation());
  expect(result.current).toBe('landscape');
});

it('updates when the phone rotates', async () => {
  const { result } = await renderHook(() => useOrientation());
  expect(result.current).toBe('portrait');
  await page.viewport(844, 390);
  await expect.poll(() => result.current).toBe('landscape');
  await page.viewport(390, 844);
  await expect.poll(() => result.current).toBe('portrait');
});
