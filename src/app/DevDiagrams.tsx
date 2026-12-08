import { useId, type ReactNode } from 'react';
import {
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
} from '../content';

function Section({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-border pt-4">
      <h2 id={id} className="font-mono text-heading">
        {`<${name}>`}
      </h2>
      {children}
    </section>
  );
}

const RIFF = `
e|----------------|
B|----------------|
G|----------------|
D|----------------|
A|-------3---5----|
E|-0-0-0---0---0--|
`;

/**
 * `#/dev/diagrams`: every lesson diagram with typical props, for writing lessons, the visual
 * baseline and a11y. Reachable by URL only. Diagrams follow the tuning in the settings.
 */
export function DevDiagrams() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-8 pb-16">
      <header className="flex flex-col gap-1">
        <p className="text-caption font-semibold tracking-[0.12em] text-gold-text uppercase">Dev</p>
        <h1 className="text-title leading-tight">Diagram gallery</h1>
        <p className="text-body text-muted">
          What a lesson&apos;s MDX can draw. Every note comes from src/theory.
        </p>
      </header>

      <Section name="Fretboard">
        <LessonFretboard
          notes={['C', 'D', 'E', 'F', 'G', 'A', 'B']}
          strings={[6]}
          root="C"
          fretRange={[0, 12]}
          label="Natural notes on the low string"
        />
      </Section>

      <Section name="NoteRing">
        <div className="grid grid-cols-2 gap-3">
          <NoteRing naturalsOnly />
          <NoteRing labels="both" roots={['C', 'A']} />
        </div>
      </Section>

      <Section name="StepPattern">
        <StepPattern scale="major" root="C" />
        <StepPattern scale="minorPent" root="A" />
      </Section>

      <Section name="IntervalShape">
        <IntervalShape root="A" interval="P5" string={6} />
      </Section>

      <Section name="IntervalTable">
        <IntervalTable intervals={['P4', 'A4', 'P5', 'P8']} />
      </Section>

      <Section name="ScaleShape">
        <ScaleShape root="A" scale="minorPent" position={1} />
        <ScaleShape root="G" scale="major" rootString={6} />
      </Section>

      <Section name="ChordBox">
        <div className="flex flex-wrap justify-center gap-4">
          <ChordBox root="C" quality="maj" rootString={5} />
          <ChordBox root="A" quality="min" rootString={5} />
          <ChordBox root="G" quality="maj" />
          <ChordBox root="E" quality="7" />
        </div>
      </Section>

      <Section name="PowerChord">
        <PowerChord root="G" string={6} />
        <PowerChord root="C" string={5} />
      </Section>

      <Section name="PianoStrip">
        <PianoStrip highlight={['E', 'F', 'B', 'C']} />
      </Section>

      <Section name="CircleOfFifths">
        <CircleOfFifths highlight={['G']} minor />
      </Section>

      <Section name="DegreeRow">
        <DegreeRow root="A" scale="minorPent" />
        <DegreeRow root="D" scale="major" highlight={['1', '3', '5']} />
      </Section>

      <Section name="Tab">
        <Tab text={RIFF} label="A riff on the low strings" />
      </Section>

      <Section name="Callout">
        <Callout tone="tip">Count up from the nut until it sticks.</Callout>
        <Callout tone="warn">The B string breaks the pattern.</Callout>
      </Section>

      <Section name="PlayButton">
        <PlayButton notes={['G2', 'G3']} />
      </Section>
    </main>
  );
}
