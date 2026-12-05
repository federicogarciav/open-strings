import { useState, type ReactNode } from 'react';
import {
  Button,
  Card,
  Chip,
  HeartBar,
  HeartIcon,
  IconButton,
  MotionProvider,
  ProgressBar,
  Sheet,
  StreakFlame,
  Toast,
  XpBadge,
} from '../ui';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `showcase-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-heading">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </section>
  );
}

const DEGREES = ['1', 'b3', '3', '5', 'b7', '7', 'b5', '2', '4', '6'];

/** `#/dev/ui`: every primitive in every state, for review, axe and the visual baseline. */
export function DevUi() {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sound, setSound] = useState(true);
  const [tuning, setTuning] = useState('Standard');

  return (
    <MotionProvider reduceMotion={reduceMotion}>
      <main className="mx-auto flex max-w-xl flex-col gap-8 px-5 pt-8 pb-16">
        <div className="flex flex-col gap-3">
          <h1 className="text-title">UI showcase</h1>
          <div>
            <Chip selected={reduceMotion} onClick={() => setReduceMotion(!reduceMotion)}>
              Reduce motion
            </Chip>
          </div>
        </div>

        <Section title="Button">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button disabled>Primary disabled</Button>
          <Button variant="secondary" disabled>
            Secondary disabled
          </Button>
          <Button variant="ghost" disabled>
            Ghost disabled
          </Button>
          <Button block>Block</Button>
        </Section>

        <Section title="IconButton">
          <IconButton label="Like">
            <HeartIcon />
          </IconButton>
          <IconButton label="Sound" pressed={sound} onClick={() => setSound(!sound)}>
            <HeartIcon filled={sound} />
          </IconButton>
          <IconButton label="Disabled" disabled>
            <HeartIcon />
          </IconButton>
        </Section>

        <Section title="Card">
          <Card className="w-full">A plain card.</Card>
          <Card className="w-full" label="Labelled card">
            A card that is also a named region.
          </Card>
        </Section>

        <Section title="Chip">
          <Chip>Static</Chip>
          {DEGREES.map((degree) => (
            <Chip key={degree} degree={degree}>
              {degree}
            </Chip>
          ))}
          {['Standard', 'Drop D', 'FACGCE'].map((name) => (
            <Chip key={name} selected={tuning === name} onClick={() => setTuning(name)}>
              {name}
            </Chip>
          ))}
        </Section>

        <Section title="ProgressBar">
          <ProgressBar value={0} label="Empty" />
          <ProgressBar value={0.4} label="Partway" />
          <ProgressBar value={1} label="Full" />
        </Section>

        <Section title="HeartBar">
          <HeartBar hearts={5} />
          <HeartBar hearts={3} />
          <HeartBar hearts={0} />
        </Section>

        <Section title="XpBadge">
          <XpBadge xp={1250} />
          <XpBadge xp={15} gain />
        </Section>

        <Section title="StreakFlame">
          <StreakFlame days={12} active />
          <StreakFlame days={12} active={false} />
        </Section>

        <Section title="Sheet">
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            Open sheet
          </Button>
          <Sheet open={sheetOpen} title="Tuning" onClose={() => setSheetOpen(false)}>
            <p className="text-body text-muted">Pick the tuning for this drill.</p>
            <Button block onClick={() => setSheetOpen(false)}>
              Done
            </Button>
          </Sheet>
        </Section>

        <Section title="Toast">
          <Toast message="Note names on" />
          <Toast tone="success" message="Correct!" />
          <Toast tone="error" message="Not quite: that was F#" />
          <Toast message="Backup saved" onDismiss={() => {}} />
        </Section>
      </main>
    </MotionProvider>
  );
}
