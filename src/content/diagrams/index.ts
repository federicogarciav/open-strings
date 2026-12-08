// The components a lesson's MDX can use without importing them (docs/PLAN.md section 7). Every
// note and position they draw comes from src/theory.
import { Card } from '../cards';
import { Callout } from './Callout';
import { ChordBox } from './ChordBox';
import { CircleOfFifths } from './CircleOfFifths';
import { DegreeRow } from './DegreeRow';
import { IntervalShape } from './IntervalShape';
import { IntervalTable } from './IntervalTable';
import { LessonFretboard } from './LessonFretboard';
import { NoteRing } from './NoteRing';
import { PianoStrip } from './PianoStrip';
import { PlayButton } from './PlayButton';
import { PowerChord } from './PowerChord';
import { ScaleShape } from './ScaleShape';
import { StepPattern } from './StepPattern';
import { Tab } from './Tab';

export { DiagramError, LessonTuning, defineDiagram, useDiagramTuning } from './diagram';
export {
  Callout,
  ChordBox,
  CircleOfFifths,
  DegreeRow,
  IntervalShape,
  IntervalTable,
  LessonFretboard,
  NoteRing,
  PianoStrip,
  PlayButton,
  PowerChord,
  ScaleShape,
  StepPattern,
  Tab,
};

export const MDX_COMPONENTS = {
  Card,
  Fretboard: LessonFretboard,
  NoteRing,
  StepPattern,
  IntervalShape,
  IntervalTable,
  ScaleShape,
  ChordBox,
  PowerChord,
  PianoStrip,
  CircleOfFifths,
  DegreeRow,
  Tab,
  Callout,
  PlayButton,
};

export { DIAGRAM_SCHEMAS, VISUAL_COMPONENTS } from './schemas';
