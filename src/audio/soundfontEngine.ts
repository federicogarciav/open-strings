import { midi } from '../theory';
import { sharedAudioContext } from './context';
import { LazyEngine, type Strike } from './engine';

type SoundfontLike = {
  load: Promise<unknown>;
  start(event: { note: number; time: number; duration: number; velocity: number }): unknown;
  stop(): unknown;
};

/** The part of smplr the engine uses, so tests can hand in a fake. */
export type SmplrLike = {
  Soundfont: (context: AudioContext, options: { instrument: string; kit: string }) => SoundfontLike;
};

export type SoundfontEngineDeps = {
  loadSmplr?: () => Promise<SmplrLike>;
  unlock?: () => AudioContext;
};

/**
 * The A/B candidate for the audition page (docs/PLAN.md section 6): smplr's MusyngKite clean
 * electric guitar, CC BY-SA 3.0. It loads from smplr's default host, so it is for the dev page
 * only; if it wins, self-host it before the app uses it.
 */
export class SoundfontEngine extends LazyEngine {
  private readonly loadSmplr: () => Promise<SmplrLike>;
  private context: AudioContext | null = null;
  private instrument: SoundfontLike | null = null;

  constructor({
    loadSmplr = () => import('smplr'),
    unlock = sharedAudioContext.unlock,
  }: SoundfontEngineDeps = {}) {
    super(unlock);
    this.loadSmplr = loadSmplr;
  }

  protected async load(context: AudioContext): Promise<void> {
    const { Soundfont } = await this.loadSmplr();
    const instrument = Soundfont(context, {
      instrument: 'electric_guitar_clean',
      kit: 'MusyngKite',
    });
    await instrument.load;
    this.context = context;
    this.instrument = instrument;
  }

  protected strike(strikes: Strike[]): void {
    const now = this.context!.currentTime;
    for (const { note, offset, duration, velocity } of strikes) {
      this.instrument!.start({
        note: midi(note),
        time: now + offset,
        duration,
        velocity: Math.round(velocity * 127),
      });
    }
  }

  protected release(): void {
    this.instrument!.stop();
  }
}
