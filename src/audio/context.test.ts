import { describe, expect, it, vi } from 'vitest';
import { createUnlocker } from './context';

function fakeContext(state: AudioContextState) {
  return { state, resume: vi.fn(() => Promise.resolve()) } as unknown as AudioContext & {
    resume: ReturnType<typeof vi.fn>;
  };
}

describe('createUnlocker', () => {
  it('has no context until the first unlock', () => {
    const create = vi.fn(() => fakeContext('suspended'));
    const unlocker = createUnlocker(create);
    expect(unlocker.current()).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('creates one context and resumes it while it is not running', () => {
    const ctx = fakeContext('suspended');
    const create = vi.fn(() => ctx);
    const unlocker = createUnlocker(create);
    expect(unlocker.unlock()).toBe(ctx);
    expect(unlocker.unlock()).toBe(ctx);
    expect(create).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(unlocker.current()).toBe(ctx);
  });

  it('leaves a running context alone', () => {
    const ctx = fakeContext('running');
    const unlocker = createUnlocker(() => ctx);
    unlocker.unlock();
    expect(ctx.resume).not.toHaveBeenCalled();
  });

  it('swallows a refused resume: the next gesture tries again', async () => {
    const ctx = fakeContext('suspended');
    ctx.resume.mockReturnValueOnce(Promise.reject(new Error('not allowed')));
    const unlocker = createUnlocker(() => ctx);
    expect(() => unlocker.unlock()).not.toThrow();
    await Promise.resolve();
    unlocker.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });
});
