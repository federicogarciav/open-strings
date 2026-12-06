export type AudioUnlocker = {
  /**
   * Creates the context on first use and resumes it if it isn't running. Call it inside a user
   * gesture: iOS only lets audio start from one.
   */
  unlock(): AudioContext;
  /** The context, or null before the first unlock. */
  current(): AudioContext | null;
};

export function createUnlocker(
  create: () => AudioContext = () => new AudioContext({ latencyHint: 'interactive' }),
): AudioUnlocker {
  let context: AudioContext | null = null;
  return {
    unlock() {
      context ??= create();
      // A refused resume leaves it suspended; the next tap tries again.
      if (context.state !== 'running') context.resume().catch(() => {});
      return context;
    },
    current: () => context,
  };
}

/** The app's one AudioContext, shared by every engine so they all start from the same tap. */
export const sharedAudioContext = createUnlocker();
