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
  Soundfont: (context: AudioContext, options: Partial<SoundfontSource>) => SoundfontLike;
};

/** Which soundfont to load, as smplr takes it. */
export type SoundfontSource = {
  /** A General MIDI instrument name, e.g. electric_guitar_clean or distortion_guitar. */
  instrument: string;
  kit: 'MusyngKite' | 'FluidR3_GM';
  /** A self-hosted copy of the soundfont file; without it smplr loads from its default host. */
  instrumentUrl?: string;
  /** Linear gain on the output; smplr's default is 5. */
  extraGain?: number;
};

export type SoundfontEngineDeps = Partial<SoundfontSource> & {
  loadSmplr?: () => Promise<SmplrLike>;
  unlock?: () => AudioContext;
};

/**
 * The A/B candidates for the audition page (docs/PLAN.md section 6 and F4.4): a smplr General MIDI
 * soundfont, the MusyngKite clean electric guitar unless told otherwise. MusyngKite is CC BY-SA 3.0
 * and FluidR3_GM CC BY 3.0. They load from smplr's default host, so they are for the dev page only,
 * except the overdrive the app offers, which is self-hosted (see ./overdrive.ts).
 */
export class SoundfontEngine extends LazyEngine {
  private readonly loadSmplr: () => Promise<SmplrLike>;
  /** What the engine loads. */
  readonly source: SoundfontSource;
  private context: AudioContext | null = null;
  private font: SoundfontLike | null = null;

  constructor({
    loadSmplr = () => import('smplr'),
    unlock = sharedAudioContext.unlock,
    instrument = 'electric_guitar_clean',
    kit = 'MusyngKite',
    instrumentUrl,
    extraGain,
  }: SoundfontEngineDeps = {}) {
    super(unlock);
    this.loadSmplr = loadSmplr;
    this.source = {
      instrument,
      kit,
      ...(instrumentUrl === undefined ? {} : { instrumentUrl }),
      ...(extraGain === undefined ? {} : { extraGain }),
    };
  }

  protected async load(context: AudioContext): Promise<void> {
    const { Soundfont } = await this.loadSmplr();
    // smplr warns that it ignores the kit and instrument once it has a URL, so send only that.
    const { instrumentUrl, extraGain, instrument, kit } = this.source;
    const options: Partial<SoundfontSource> = instrumentUrl
      ? { instrumentUrl }
      : { instrument, kit };
    if (extraGain !== undefined) options.extraGain = extraGain;
    const font = Soundfont(context, options);
    await font.load;
    this.context = context;
    this.font = font;
  }

  /** smplr's gain is velocity squared, so the volume scales velocity by its square root. */
  protected override atVolume(velocity: number): number {
    return velocity * Math.sqrt(this.volume);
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
