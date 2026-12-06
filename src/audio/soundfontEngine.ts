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
  /** A General MIDI instrument name, e.g. electric_guitar_clean or distortion_guitar. */
  instrument?: string;
  kit?: 'MusyngKite' | 'FluidR3_GM';
};

/**
 * The A/B candidates for the audition page (docs/PLAN.md section 6 and F4.4): a smplr General MIDI
 * soundfont, the MusyngKite clean electric guitar unless told otherwise. MusyngKite is CC BY-SA 3.0
 * and FluidR3_GM CC BY 3.0. They load from smplr's default host, so they are for the dev page only;
 * self-host one before the app uses it.
 */
export class SoundfontEngine extends LazyEngine {
  private readonly loadSmplr: () => Promise<SmplrLike>;
  private readonly instrument: string;
  private readonly kit: string;
  private context: AudioContext | null = null;
  private font: SoundfontLike | null = null;

  constructor({
    loadSmplr = () => import('smplr'),
    unlock = sharedAudioContext.unlock,
    instrument = 'electric_guitar_clean',
    kit = 'MusyngKite',
  }: SoundfontEngineDeps = {}) {
    super(unlock);
    this.loadSmplr = loadSmplr;
    this.instrument = instrument;
    this.kit = kit;
  }

  protected async load(context: AudioContext): Promise<void> {
    const { Soundfont } = await this.loadSmplr();
    const font = Soundfont(context, { instrument: this.instrument, kit: this.kit });
    await font.load;
    this.context = context;
    this.font = font;
  }

  protected strike(strikes: Strike[]): void {
    const now = this.context!.currentTime;
    for (const { note, offset, duration, velocity } of strikes) {
      this.font!.start({
        note: midi(note),
        time: now + offset,
        duration,
        velocity: Math.round(velocity * 127),
      });
    }
  }

  protected release(): void {
    this.font!.stop();
  }
}
