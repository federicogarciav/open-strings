import { useAudio } from '../../audio';
import { Button } from '../../ui';
import { defineDiagram } from './diagram';
import { playButtonSchema as schema, toNote } from './schemas';

function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width={16} height={16} className="fill-current">
      <path d="M4 2.5v11l9-5.5z" />
    </svg>
  );
}

/** `<PlayButton notes={['G2', 'G3']}>`: plays the notes on the guitar sound, if sound is on. */
export const PlayButton = defineDiagram('PlayButton', schema, function PlayButtonView(p) {
  const audio = useAudio();
  const notes = p.notes.map((n) => toNote(n)!);
  const play = () => {
    // Called from the tap: init unlocks the audio on iOS. Play after the load, since the engine
    // drops a note that waits on it too long (F16.3) and a Play tap should always sound.
    void audio.init().then(() => {
      if (notes.length === 1) audio.playNote(notes[0]!);
      else audio.playNotes(notes, p.mode ?? 'arp');
    });
  };
  return (
    <Button
      variant="secondary"
      className="self-start"
      aria-label={p.label ?? `Play ${p.notes.join(' ')}`}
      onClick={play}
    >
      <PlayIcon />
      Play
    </Button>
  );
});
