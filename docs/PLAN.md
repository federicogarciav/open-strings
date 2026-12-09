# Open Strings: Development Plan

A phone-first, Duolingo-style app to learn music theory and the guitar fretboard. Federico builds it one feature at a time with Claude Code. Each feature is built with `/feature-start <ID>` and shipped with `/ship-commit`.

Version 2.0, December 2026. This file lives in the repo as `docs/PLAN.md` and is the source of truth.

---

## 0. How to use this doc

1. **Setup (once).** Do F0 by hand-holding Claude through `/feature-start F0.1` and so on. F0.3 copies the starter kit (CLAUDE.md, skills, agents, hooks) into the repo.
2. **Build.** `/feature-start F2.3` builds one sub-feature. `/feature-start F2` builds all of F2 in order. The skill reads this file, writes the tests first, implements, ticks the boxes below, and cannot finish while a box under that ID is still open (a Stop hook enforces it).
3. **Ship.** `/ship-commit` reviews everything marked `built`, launches independent reviewer subagents, runs every suite, checks the tests were not weakened, then commits to `main` and pushes. CI deploys only if it is green. Ship after every sub-feature or every feature, your call. Smaller is safer.
4. **Content** runs in parallel once F8 is done: `/feature-start C1`, `/feature-start C2`... (section 13).
5. Between features run `/clear`. A fresh context per feature gives better results and the plan carries the memory.

**Conventions in the build plan (section 12)**

- `#### F3.2 Title` is a sub-feature. The ID is what you pass to the skills.
- `Status:` is `todo`, `in progress`, `built` or `shipped`. The skills update it.
- `- [ ]` boxes under **Tasks**, **Tests** and **Done when** (acceptance criteria) are ticked by `/feature-start` only when done with evidence.
- Boxes starting with **You:** are checks only you can do on your phone. Claude doesn't tick them and the gate ignores them; `/feature-start` lists them at the end, and you tick them yourself.
- Boxes are never reworded to make them easier. Scope changes go through you, and get logged in the **Plan changes** table at the end.

---

## 1. Product summary

| | |
|---|---|
| User | Right-handed guitarist, plays by ear, rock/punk/pop punk/emo/metal. Almost no theory. Can't read the fretboard without counting. |
| Goal | Know the neck and enough theory to compose and jam. |
| Usage | 5 to 10 minutes at a time, mostly on phone, often no guitar in hand. Months of use. |
| Core loop | Learn path (lessons in strict order) + Practice (free drills, spaced review) + Jam (scale map on the neck). |
| Platform | PWA, installable, works offline. Hosted on GitHub Pages. |
| Not in v1 | Ear training, accounts, backend sync, rhythm, notation reading, microphone input. |

**Tabs:** Learn, Practice, Jam, Profile.

---

## 2. Tech stack

Versions checked on npm Dec 5, 2026. Let Claude Code install `latest` and pin what it gets.

| Concern | Choice | Why |
|---|---|---|
| Build | Vite 8 + React 19 + TypeScript (strict) | Agreed. Fast, simple static output. |
| Routing | React Router, **HashRouter** | GitHub Pages has no SPA fallback; hash routes avoid 404s on refresh. |
| State | Zustand | Tiny, no boilerplate, easy to persist. |
| Styling | Tailwind CSS 4 + CSS variables for tokens | Fast iteration with Claude Code; tokens keep the theme in one place. |
| Fonts | Libre Caslon Text + Instrument Sans via `@fontsource/libre-caslon-text` and `@fontsource-variable/instrument-sans` (OFL) | Self-hosted, so the offline PWA has its fonts and nothing loads from a third party. |
| Theory math | `tonal` (6.x) wrapped by our own `src/theory` module | Correct enharmonic spelling (F# vs Gb) is fiddly; tonal does it. Our wrapper adds fretboard/tuning logic and keeps tonal swappable. |
| Content | MDX (`@mdx-js/rollup`) + YAML frontmatter, validated with `zod` | Markdown text with real React diagram components inline. |
| Audio | Tone.js `Sampler` + self-hosted clean electric samples (see section 6) | Real sampled guitar, pitch-shifts between sample points. |
| PWA | `vite-plugin-pwa` (Workbox) | Manifest, service worker, precache app + samples. |
| Tests | Vitest (Node + Browser Mode), fast-check, Playwright, axe, Lighthouse CI, Stryker | Full layout in section 10. |
| Lint/format | ESLint + Prettier, run by Lefthook git hooks | Pre-commit: lint/format staged. Pre-push: `npm run check`. |
| Deploy | GitHub Action: full checks, then `actions/deploy-pages` | Push to `main` = live, only if every suite passes. |

Scripts: `npm run check` (fast, ~1 min: types, lint, unit, component, content) and `npm run check:full` (check + build + e2e + Lighthouse). Details in section 10.

---

## 3. Architecture

```
src/
  theory/        Pure TS, no React. Notes, intervals, scales, chords, keys, tunings, fret math.
  fretboard/     <Fretboard> SVG component + helpers (marker layout, tap hit-testing).
  audio/         AudioEngine interface + ToneSamplerEngine. Lazy init on first tap.
  storage/       StorageAdapter interface, LocalStorageAdapter, repositories, migrations.
  engine/        Domain logic: unlock rules, XP, streak, hearts, SRS scheduler, question generators.
  quiz/          Question type UIs (one component per type) + answer checking.
  lesson/        Lesson player: cards then quiz, hearts, mistake re-queue, results.
  content/       Loader for MDX lessons, frontmatter schema, diagram components registry.
  features/
    learn/       Path map (units, lessons, locks).
    practice/    Drill picker, difficulty, review session.
    jam/         Jam mode.
    profile/     Stats, settings, attributions.
  ui/            Design system primitives (Button, Card, ProgressBar, Sheet, Toast, HeartBar...).
  app/           Shell, routes, tab bar, providers.
content/
  units/01-alphabet/unit.yaml
  units/01-alphabet/01-seven-letters.mdx
  ...
public/samples/guitar-electric/*.mp3
```

**Dependency rule:** `theory` imports nothing from the app. `engine` imports `theory` and `storage` only. UI imports everything. This keeps the hard logic testable without a browser.

### Key flows

- **Lesson:** Learn tab -> tap unlocked lesson -> cards (swipe) -> quiz (5 to 10 questions, wrong ones re-queued at the end) -> results (XP, accuracy, streak) -> next lesson unlocks -> every fretboard fact answered goes into SRS.
- **Hearts empty:** quiz pauses -> "Refill round": 3 to 5 easy review questions from mastered items -> each correct = +1 heart -> lesson resumes where it stopped. Never a hard block.
- **Practice:** pick drill + difficulty + tuning -> endless or 20-question set -> XP + SRS updates.
- **Review:** due SRS items first, then weakest items, mixed types.

---

## 4. Data model

```ts
// ---------- theory ----------
type PitchClass = `${'C'|'D'|'E'|'F'|'G'|'A'|'B'}${''|'#'|'b'|'##'|'bb'}`; // spelled, e.g. F#, Bb, E#, F##
type Note = { pc: PitchClass; octave: number };            // e.g. E2
type Tuning = { id: 'standard'|'dropD'|'facgce'; name: string; strings: Note[] }; // index 0 = low string
type FretPos = { string: number; fret: number };            // string 1 = high e (guitar convention), 6 = low
type ScaleId = 'major'|'naturalMinor'|'minorPent'|'majorPent'|'blues'|'harmonicMinor'
             |'dorian'|'phrygian'|'lydian'|'mixolydian'|'locrian';
type ChordQuality = '5'|'maj'|'min'|'dim'|'aug'|'sus2'|'sus4'|'maj7'|'min7'|'7'|'add9'|'m7b5';

// ---------- content ----------
type Unit   = { id: string; order: number; title: string; summary: string; color: string; lessonIds: string[] };
type Lesson = { id: string; unitId: string; order: number; title: string; goals: string[];
                xp: number; quiz: QuizSpec[]; srsTags: string[] };   // body = compiled MDX component
type QuizSpec =
  | { type: 'generated'; generator: GeneratorId; params: Record<string, unknown>; count: number }
  | { type: 'static'; question: StaticQuestion };

// ---------- runtime questions ----------
type QuestionType =
  | 'findNote'        // "Tap every C on strings 5-6, frets 0-12"
  | 'nameNote'        // fretboard shows a dot, pick the name
  | 'buildInterval'   // root shown, tap the major 3rd
  | 'nameInterval'    // two dots shown, name the interval
  | 'completeScale'   // shape with gaps, tap missing notes
  | 'spellScale'      // order note chips: D major
  | 'spellChord'      // pick the notes of A minor
  | 'keyQuestion'     // "IV in G?", "which key has 2 sharps?"
  | 'placeShape'      // drag/tap root to place a power chord / octave shape
  | 'multipleChoice'; // authored concept checks
type Question = { id: string; type: QuestionType; prompt: string; payload: unknown;
                  answer: unknown; srsItemId?: string; difficulty: 1|2|3|4|5 };

// ---------- progress (persisted) ----------
type Progress = {
  schemaVersion: number;
  completedLessons: Record<string, { firstAt: string; bestAccuracy: number; timesDone: number }>;
  xp: { total: number; byDay: Record<string /*YYYY-MM-DD*/, number> };
  streak: { current: number; longest: number; lastActiveDay: string; freezes: number };
  hearts: { current: number; max: 5; lastRefillDay: string };
  dailyGoalXp: 10|20|30|50;
  updatedAt: string;
};
type SrsItem = {                // one memorable fact
  id: string;                   // e.g. "note:standard:s6f5"  "interval:M3"  "key:G:IV"
  kind: 'note'|'interval'|'scaleDegree'|'keyChord'|'shape';
  box: 0|1|2|3|4|5;             // Leitner box
  due: string; seen: number; correct: number; lastAt: string; updatedAt: string;
};
type Attempt = { id: string; at: string; questionType: QuestionType; srsItemId?: string;
                 correct: boolean; ms: number; source: 'lesson'|'practice'|'review'|'refill' };
type Settings = { tuning: Tuning['id']; labels: 'names'|'degrees'|'none'; sound: boolean;
                  guitarSound: 'clean'|'overdrive'|'highGain';  // Federico's picks in F4.4
                  volume: number; accidentals: 'sharps'|'flats'|'auto'; fretCount: 12|15|22|24;
                  reduceMotion: boolean; updatedAt: string };
type Jam = { root: PitchClass; scale: ScaleId; tuning: Tuning['id'];   // Jam mode's picks (F13)
             position: 'all'|'box1'..'box5'|'3nps1'..'3nps7'; labels: 'names'|'degrees'|'none';
             updatedAt: string };
```

### Storage layer (sync-ready)

```ts
interface StorageAdapter {            // swappable: LocalStorageAdapter now, SyncAdapter later
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(prefix?: string): Promise<string[]>;
}
```

- Async API even though localStorage is sync, so a network/IndexedDB adapter drops in with no UI changes.
- Keys namespaced: `os:v1:progress`, `os:v1:settings`, `os:v1:srs`, `os:v1:attempts`, `os:v1:jam`.
- Repositories (`ProgressRepo`, `SrsRepo`, `SettingsRepo`, `AttemptLog`, `JamRepo`) are the only code that touches the adapter.
- Every record has `updatedAt`; attempts are append-only with UUIDs (cap at last 5,000). This makes future merge simple: union attempts, last-write-wins on records.
- `schemaVersion` + `migrations/` folder. Export/import progress as JSON in Profile (manual backup now, cheap insurance before sync exists).
- localStorage ~5 MB limit is plenty; if attempts grow, move to IndexedDB behind the same interface.

---

## 5. Gamification rules

| Mechanic | Rule |
|---|---|
| XP | Lesson: 10 base + 5 if no mistakes. Practice/review: 1 per correct answer. Refill rounds give hearts, not XP. |
| Daily goal | Pick 10/20/30/50 XP (default 20). Ring on Learn tab. |
| Streak | +1 day when daily goal is hit (local time). 1 streak freeze earned per 7-day streak, max 2 banked, used automatically. |
| Hearts | Max 5. Wrong answer in a **lesson** = -1. Practice never costs hearts. Full refill at start of each day. |
| Hearts at 0 | Refill round (3 to 5 review questions, +1 heart per correct, min 3 hearts to resume). Lesson then resumes. Never a lockout. |
| Lesson pass | Lesson ends when every question has been answered correctly once (wrong ones re-queued at the end). Accuracy is recorded, not gated. |
| Unlock | Strictly in order. Next lesson unlocks when the previous one is completed. Unit checkpoint must be done to open next unit. |
| Replay | Completed lessons can be replayed anytime for XP (half value). |
| Celebrations | Small confetti on lesson complete, bigger on unit complete and streak milestones (7, 30, 100). Respect `reduceMotion`. |

### SRS (Leitner, simple and transparent)

- Boxes 0 to 5 with intervals: 0 (same session), 1, 3, 7, 16, 35 days.
- Correct: box +1. Wrong: back to box 1. Fast correct answers (< 2 s) on note items can skip a box.
- Items are created the first time a fact is answered in a lesson (`srsTags` on the lesson say which item kinds to create).
- Review session: all due items, then fill to 15 with lowest-accuracy items.
- Upgrade path: swap scheduler for FSRS (`ts-fsrs`) behind the same `Scheduler` interface if Leitner feels off.

---

## 6. Audio: sampled guitar

### Options checked (Dec 5, 2026)

| Source | Sound | License | Notes |
|---|---|---|---|
| **tonejs-instruments `guitar-electric`** (nbrosowsky) | Clean electric, recorded samples. Source listed as Karoryfer. | Code MIT, samples **CC BY 3.0** (per repo README) | 17 samples, roughly every minor 3rd: C#2, E2, F#2, A2, C3, D#3, F#3, A3, C4, D#4, F#4, A4, C5, D#5, F#5, A5, C6. mp3 + ogg. |
| smplr `Soundfont` `electric_guitar_clean`, MusyngKite set | Decent, a bit GM-flavored | CC BY-SA 3.0 (midi-js-soundfonts) | Easiest API; loads from gleitz CDN by default, can be self-hosted. |
| smplr / midi-js FluidR3_GM `electric_guitar_clean` | Thinner | CC BY 3.0 | Fallback. |

### Recommendation

**Use tonejs-instruments `guitar-electric`, self-hosted, loaded with `Tone.Sampler`.**

- It is a real clean electric and the license is permissive (attribution only).
- The range covers every tuning: lowest needed note is D2 (drop D) and F2 (FACGCE), both within one or two semitones of the C#2/E2 samples. Top is E6 (24th fret high e), 4 semitones above C6, fine for pitch-shifting.
- Copy the `.mp3` files into `public/samples/guitar-electric/` (do not hotlink), precache them with the service worker so sound works offline.
- Use `Tone.Sampler` directly with a `urls` map, not the repo's `SampleLibrary` helper.
- Add an attribution line in Profile > About: "Guitar samples: tonejs-instruments by Nicholaus Brosowsky (source: Karoryfer Samples), CC BY 3.0." Link the repo and license.
- I verified the README license and file list; I could not open the Karoryfer page itself from here, so confirm attribution wording when you download.

**F4 includes an audition page** (`#/dev/audio`) that plays all six open strings of each tuning and a chromatic run on both candidates. If tonejs-instruments sounds bad on your phone speaker, switch to smplr MusyngKite `electric_guitar_clean` (self-host, CC BY-SA attribution). The `AudioEngine` interface makes this a one-file swap.

### Audio engine spec

```ts
interface AudioEngine {
  init(): Promise<void>;                 // call from first user gesture (Tone.start())
  playNote(n: Note, opts?: { velocity?: number; duration?: number }): void;
  playNotes(ns: Note[], mode: 'chord'|'arp', gapMs?: number): void;
  stopAll(): void;
  readonly ready: boolean;
}
```

Gotchas: iOS needs a user gesture before audio starts; the iPhone silent switch mutes Web Audio (show a one-time hint in Settings). Add a light reverb + short release so pitch-shifted samples sound natural. Note from fret = tuning string note + fret semitones (in `theory`).

---

## 7. Visual design system

**Feel:** light, classic and a little editorial, taken from Federico's Les Paul Traditional Pro: aged-cream paper, black ink and dark gold hardware. Big tap targets, little text, and the fretboard is the hero. v1 ships in light mode only; dark mode is in section 14.

**Rules:** hairline borders, no drop shadows. 6 px corners. Primary buttons are black with ivory text. Gold is kept for achievement: done lessons, XP and progress. The one ornament is the body binding, a black, cream, black stripe, used above the tab bar and on unit headers. No gradients, no emoji.

**F16 additions:** units read like songbook chapters, headed by a large Caslon unit number. In a lesson, the header is rosewood (`--wood`) with an ivory progress string, and on phones the question's board runs edge to edge under it. Note-name answers are round chips, the one shape besides 6 px corners. Wide screens (1024 px and up) swap the bottom tab bar for a left rail. Motion uses the `--dur-*` and `--ease-*` tokens and animates only `transform` and `opacity`.

### Tokens

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F2ECDF` | App background (aged cream) |
| `--surface` | `#FBF8F1` | Cards, tab bar, sheets (ivory) |
| `--surface-2` | `#EAE2D2` | Raised, inputs, chips |
| `--border` | `#D9CFBD` | Hairlines, empty progress track |
| `--text` | `#1B1815` | Primary text and primary buttons (ebony) |
| `--text-muted` | `#645B50` | Secondary text |
| `--on-primary` | `#FBF8F1` | Text on primary buttons, dark degree markers and the fretboard |
| `--gold` | `#8B6B2E` | Done lessons, XP, progress, ornaments (not for small text) |
| `--gold-text` | `#6E5320` | Gold text: eyebrows, labels |
| `--success` | `#2F6B45` | Correct |
| `--success-bg` | `#E3EBDD` | Correct-answer panel |
| `--error` | `#A3242C` | Wrong, hearts |
| `--streak` | `#B4470F` | Streak flame |
| `--wood` | `#2E211A` | Fretboard (rosewood) |
| `--fret` | `#B9AE9C` | Fret wires (nickel) |
| `--string` | `#D8D2C6` | Strings (thicker for low strings) |
| `--inlay` | `#E9E0CC` | Fret inlays (cream dots) |

### Degree colors (used everywhere: fretboard, chips, diagrams)

Named after classic guitar finishes. Label is the color of text drawn on top of the fill.

| Degree | Color | Hex | Label |
|---|---|---|---|
| Root (1) | Cherry | `#B3202F` | `--on-primary` |
| 3rd / b3 | Mustard | `#D9A42B` | `--text` |
| 5th | Pelham blue | `#2F6A9A` | `--on-primary` |
| 7th / b7 | Inverness green | `#2C6B4E` | `--on-primary` |
| 2, 4, 6 and others | Nickel | `#B9B0A4` | `--text` |
| b5 (blue note) | Seafoam | `#3E9C93` | `--text` |

Roots are always also drawn as a **square-ish rounded marker** (others are circles) so it works for color-blind users too. Every marker has a 2 px `--on-primary` ring, so the darker fills still stand out on the rosewood board.

### Type and layout

- Libre Caslon Text (bold) for titles, unit names and quiz questions; Instrument Sans for everything you read and tap. Both are self-hosted through Fontsource so the app works offline and makes no third-party requests. Tabular numbers for XP.
- Sizes: 28 title, 20 heading, 16 body, 13 caption. Lesson cards max ~40 words.
- Min tap target 44x44 px. Bottom tab bar, thumb-reachable primary button pinned at bottom.
- Motion: 150 to 250 ms ease-out. Correct = green pulse + soft "ding" style feedback via the played note. Wrong = short shake + correct answer revealed.

### Fretboard component

- Horizontal, nut on the left (right-handed view), **high e on top, low E on the bottom** (matches tab).
- Props: `tuning`, `fretRange [from, to]`, `markers[]` (`{string, fret, label?, degree?, variant: 'filled'|'ghost'|'outline', pulse?}`), `onTap(pos)`, `showNoteNames`, `highlightRange`, `interactive`.
- Inlays at 3, 5, 7, 9, 12 (double), 15, 17, 19, 21, 24. Fret numbers under the neck.
- Fret widths: slightly decreasing (compressed real ratio) but never below tap size.
- **Portrait:** shows a window of about 5 to 7 frets, auto-fitted to the question's fret range, swipe to pan. A mini-map strip shows where the window sits.
- **Landscape:** shows 0 to 12 (or 15) at once. Jam and Practice suggest rotating with a small hint.
- **Vertical view (F3.5):** in portrait, a button on the board turns it vertical (nut on top, low E on the left, like a chord chart) when the range doesn't fit without panning. Fret cells stay at least 44 px.
- Tapping a fret plays the note (if sound on). Tap hit area = whole fret cell for that string.

### Diagram components (for lessons)

`<Fretboard>`, `<NoteRing>` (12 notes on a circle, naturals vs sharps), `<StepPattern>` (W W H boxes), `<IntervalShape>`, `<IntervalTable>` (names by half steps), `<ScaleShape root scale position>`, `<ChordBox>` (classic vertical chord diagram), `<PowerChord root string>`, `<PianoStrip>` (just to show "no black key between E-F and B-C"), `<CircleOfFifths highlight>`, `<DegreeRow scale root>`, `<Tab>` (renders short tab text), `<Callout tone="tip|warn">`, `<PlayButton notes>`. All diagram notes are **computed by `theory`**, never hand-typed, so content can't drift into wrong positions.

---

## 8. Content format

One MDX file per lesson. Frontmatter = metadata + quiz spec. Body = cards separated by `<Card>`.

```mdx
---
id: u2-l2-octave-shapes
unit: u2
order: 2
title: Octave shapes
goals:
  - Find any note's octave two strings up
  - Know the B-string shift
xp: 10
srsTags: [note]
quiz:
  - type: generated
    generator: findOctave
    params: { strings: [6, 5, 4], frets: [0, 10], naturalsOnly: true }
    count: 4
  - type: generated
    generator: nameNote
    params: { strings: [4, 3], frets: [0, 12], naturalsOnly: true }
    count: 3
  - type: static
    question:
      kind: multipleChoice
      prompt: Why does the octave shape shift on the B string?
      options: [The B string is tuned a 3rd above G, not a 4th, Frets get smaller, It doesn't]
      answer: 0
---

<Card title="Same note, higher">
<Fretboard fretRange={[0,7]} root="G" markers={[{string:6,fret:3},{string:4,fret:5}]} />
Two strings up, two frets right. Same note, one octave higher.
<PlayButton notes={["G2","G3"]} />
</Card>

<Card title="The B-string shift">
<Fretboard fretRange={[0,9]} root="G" markers={[{string:4,fret:5},{string:2,fret:8}]} />
Crossing onto the B string? Shift **one more** fret.
</Card>
```

- `unit.yaml`: `id, order, title, summary, color, checkpointLessonId`.
- `npm run content:check`: validates every frontmatter with zod, checks generator ids and params, unique ids, contiguous orders, every card has a visual, no card over 50 words, every unit has a checkpoint.
- Generators live in `engine/generators/`. Each is a pure function `(params, tuning, rng) => Question`, seeded so tests are deterministic.
- Generators respect the current tuning (FACGCE notes on string 6 are F, not E).

### Writing style guide (for content sessions)

- One idea per card, 3 to 6 cards per lesson. Show first, then 1 to 2 sentences.
- Use rock/punk/emo/metal references by technique, not by copying songs ("the classic pop punk I-V-vi-IV", "a chugging E5 riff in drop D").
- Always tie theory back to the neck: "where is it, what shape is it".
- Quiz: 5 to 10 questions, at least 60% fretboard-based, generated where possible.
- End each unit with a **Checkpoint** lesson: 12 mixed questions, no new content.

---

## 9. Syllabus

12 units, 78 lessons. Each lesson ~5 to 8 minutes. `Q:` lists the quiz/drill types. Generators in `code` font.

### Unit 1: The musical alphabet
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 1.1 | Seven letters | Notes are A to G, then repeat | `NoteRing` naturals only | multipleChoice, "what comes after G" `alphabetStep` |
| 1.2 | Half steps and the gaps | 12 notes; no sharp between E-F and B-C | `NoteRing` full, `PianoStrip` | `alphabetStep` with sharps, multipleChoice |
| 1.3 | Sharps and flats | C# = Db, same sound two names | `NoteRing` with dual labels | `enharmonic`, multipleChoice |
| 1.4 | Open strings | E A D G B E, plus how tunings change them | `Fretboard` open strings, tuning toggle | `nameNote` frets 0 |
| 1.5 | One fret = one half step | Count up a string; 12th fret = open note again | `Fretboard` single string, 0 to 12 | `nameNote` string 6, frets 0-5 |
| 1.6 | Checkpoint | | | mixed |

### Unit 2: Map the low strings (power chord roots)
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 2.1 | Natural notes on the low E | E F G A B C D E across 12 frets | `Fretboard` string 6 labeled | `findNote` s6, `nameNote` s6 |
| 2.2 | Natural notes on the A string | Same on string 5 | `Fretboard` s5 | `findNote` s5, `nameNote` s5 |
| 2.3 | Landmarks | Inlay dots as anchors (G at 3, A at 5, B at 7 on low E...) | `Fretboard` inlays highlighted | `nameNote` landmark frets |
| 2.4 | Sharps and flats on low strings | Fill in the in-between notes | `Fretboard` s6/s5 all notes | `findNote` incl. accidentals |
| 2.5 | Checkpoint | | | mixed, timed bonus |

### Unit 3: Map the whole neck
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 3.1 | Octave shapes | 2 strings up, 2 frets over | `Fretboard` octave pairs | `findOctave` |
| 3.2 | The B-string shift | Add one fret when crossing to B | `Fretboard` shapes s4->s2, s3->s1 | `findOctave` upper strings |
| 3.3 | D and G strings | Find via octaves from E/A | `Fretboard` s4/s3 | `findNote` s4/s3, `nameNote` |
| 3.4 | B and high e | High e = low E; B via octave | `Fretboard` s2/s1 | `findNote` s2/s1 |
| 3.5 | One note everywhere | Every C on the neck (6 places up to fret 12) | `Fretboard` all Cs | `findNote` all strings |
| 3.6 | Checkpoint | | | mixed |

### Unit 4: Intervals
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 4.1 | Whole and half steps | W = 2 frets, H = 1 fret | `StepPattern`, single string | `buildInterval` W/H |
| 4.2 | Naming intervals | m2 to octave by semitones | table + `IntervalShape` | `nameInterval` by count |
| 4.3 | Perfect 5th | The power chord interval, shape on adjacent strings | `IntervalShape` P5 | `buildInterval` P5 |
| 4.4 | Perfect 4th | Next string same fret; why 5th upside down = 4th | `IntervalShape` P4 | `buildInterval`, `nameInterval` |
| 4.5 | Major vs minor 3rd | Happy vs sad color, 4 vs 3 frets | two shapes side by side | `buildInterval` M3/m3 |
| 4.6 | Shapes across strings | Same interval, different shape near B string | `IntervalShape` with shift | `nameInterval` mixed strings |
| 4.7 | Checkpoint | | | mixed |

### Unit 5: Power chords and riffs
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 5.1 | What a power chord is | Root + 5th (+ octave), no 3rd = no major/minor | `PowerChord`, degree colors | `spellChord` 5 |
| 5.2 | Root on 6 vs root on 5 | Name any power chord by its root | `PowerChord` both | `placeShape` power chord by name |
| 5.3 | Drop D | Low string down to D; one-finger power chords | tuning toggle demo, `Fretboard` | `placeShape` in dropD, `nameNote` s6 dropD |
| 5.4 | Power chord progressions | Move riffs by interval (up a 4th, down a whole step) | `Tab` + `Fretboard` | `placeShape` sequences |
| 5.5 | Checkpoint | | | mixed |

### Unit 6: The major scale
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 6.1 | The formula | W W H W W W H | `StepPattern` | `spellScale` from formula |
| 6.2 | C major | All naturals; why | `NoteRing`, `DegreeRow` | `spellScale` C, `findNote` |
| 6.3 | Scale degrees | Notes as numbers 1 to 7 | `DegreeRow` | `scaleDegree` ("5th of C?") |
| 6.4 | Sharp keys: G and D | Formula forces sharps | `DegreeRow` | `spellScale` G, D, A |
| 6.5 | Flat keys: F and Bb | Formula forces flats | `DegreeRow` | `spellScale` F, Bb |
| 6.6 | On one string | Major scale along a single string | `Fretboard` single string | `completeScale` one string |
| 6.7 | Shape: root on 6 | One-octave + full position shape | `ScaleShape` major root 6 | `completeScale` |
| 6.8 | Shape: root on 5 | Second movable shape | `ScaleShape` major root 5 | `completeScale` |
| 6.9 | Checkpoint | | | mixed |

### Unit 7: Keys
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 7.1 | What a key is | Key = home note + its scale | diagram + `PlayButton` | multipleChoice |
| 7.2 | Circle of fifths (sharps) | Each 5th up adds a sharp | `CircleOfFifths` | `keyQuestion` sharps count |
| 7.3 | Flat side | Each 4th up adds a flat | `CircleOfFifths` | `keyQuestion` flats |
| 7.4 | Guitar keys | Why E, A, D, G rule rock (open strings) | `Fretboard` open strings in key | `keyQuestion` |
| 7.5 | Find the key of a riff | Given notes, pick the key | `Tab` | `keyFromNotes` |
| 7.6 | Checkpoint | | | mixed |

### Unit 8: Chords and progressions
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 8.1 | Triads | Stack 1-3-5 | `DegreeRow` stacked | `spellChord` maj |
| 8.2 | Major, minor, diminished | Change the 3rd/5th | three `ChordBox` | `spellChord` maj/min/dim |
| 8.3 | Chords in a key | I ii iii IV V vi vii° | `DegreeRow` + chord row | `keyQuestion` "IV in G" |
| 8.4 | Roman numerals | Talk about progressions in any key | table | `keyQuestion` numeral<->chord |
| 8.5 | The pop punk progression | I-V-vi-IV and its rotations | `ChordBox` row, `PlayButton` | `keyQuestion` transpose |
| 8.6 | I-IV-V and punk | Three-chord songs | power chord row | `placeShape` progressions |
| 8.7 | Triad shapes up top | Small triads on strings 1-3 | `ChordBox` triads | `placeShape` triad |
| 8.8 | Checkpoint | | | mixed |

### Unit 9: Pentatonics and blues
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 9.1 | Minor pentatonic | 1 b3 4 5 b7 | `DegreeRow` | `spellScale` minorPent |
| 9.2 | Box 1 | The classic shape | `ScaleShape` minorPent pos 1 | `completeScale` |
| 9.3 | Boxes 2 and 3 | Connect up the neck | `ScaleShape` pos 2, 3 | `completeScale` |
| 9.4 | Boxes 4 and 5 | Full neck coverage | `ScaleShape` pos 4, 5 | `completeScale` |
| 9.5 | Major pentatonic | Same shapes, different root | relative roots marked | `findNote` roots |
| 9.6 | The blues note | Add b5 | `ScaleShape` blues | `completeScale` blues |
| 9.7 | Checkpoint | | | mixed |

### Unit 10: Minor keys and modes (the dark stuff)
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 10.1 | Natural minor | 1 2 b3 4 5 b6 b7 | `DegreeRow`, `StepPattern` | `spellScale` |
| 10.2 | Relative minor | Same notes as major, start on 6 | `NoteRing` two roots | `keyQuestion` relative |
| 10.3 | Minor scale shapes | Root on 6 and 5 | `ScaleShape` naturalMinor | `completeScale` |
| 10.4 | Chords in minor | i ii° III iv v VI VII; i-VI-III-VII | `ChordBox` row | `keyQuestion` minor |
| 10.5 | Harmonic minor | Raised 7, the metal sound | `ScaleShape` harmonicMinor | `completeScale`, `spellScale` |
| 10.6 | Modes as colors | Dorian, Phrygian, Mixolydian, Lydian = one note changed vs major/minor | `DegreeRow` diff highlight | `spellScale` modes |
| 10.7 | Phrygian for metal | b2 over a low pedal | `Fretboard` low string riff | `completeScale` phrygian |
| 10.8 | Checkpoint | | | mixed |

### Unit 11: Richer chords and alternate tunings
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 11.1 | Sus2 and sus4 | Replace the 3rd | `ChordBox` | `spellChord` sus |
| 11.2 | Seventh chords | maj7, m7, 7 | `ChordBox` | `spellChord` 7ths |
| 11.3 | add9 and ringing open strings | The emo sparkle | `ChordBox` with open strings | `spellChord` add9 |
| 11.4 | FACGCE: why it rings | Open strings = Fmaj7(add9) colors | `Fretboard` facgce open | `nameNote` facgce |
| 11.5 | Shapes in FACGCE | Moving one shape, open strings as drones | `Fretboard` facgce | `findNote`, `placeShape` facgce |
| 11.6 | Checkpoint | | | mixed |

### Unit 12: Composing toolkit
| # | Lesson | Goal | Visuals | Q |
|---|---|---|---|---|
| 12.1 | Build a progression | Pick key, pick numerals, voice them | `ChordBox` builder | `keyQuestion` |
| 12.2 | Borrowed chords | bVI and bVII in major (punk/emo favorite) | `CircleOfFifths` | `keyQuestion` borrowed |
| 12.3 | Riff from a scale | Pick root + scale, write a 1-bar idea | `Tab`, `ScaleShape` | `completeScale` riff gaps |
| 12.4 | Chord tones | Land on 1/3/5 of the current chord | degree-colored `Fretboard` | `findNote` chord tones in shape |
| 12.5 | Capstone | Plan a song sketch: key, progression, scale for solo | summary cards | mixed, longest checkpoint |

### Practice drills and difficulty levels

| Drill | L1 | L2 | L3 | L4 | L5 |
|---|---|---|---|---|---|
| Find the note | Naturals, 1 string, frets 0-5 | Naturals, 1 string, 0-12 | Naturals, all strings, 0-12 | All notes, all strings, 0-12 | All notes, 0-24, 5 s timer |
| Name the note | same ladder | | | | |
| Intervals | W/H only | P4/P5/8va | 3rds and 6ths | All, adjacent strings (standard) | All, across B string (standard) |
| Scale patterns | Major/minorPent box 1 | Major 2 shapes | Pent all boxes | Minor + harmonic minor | Modes |
| Chords and keys | Major triads | Min/dim triads | Chords in major keys | Minor keys | 7ths, borrowed |
| Power chords | Root 6 | Root 5 | Mixed | Drop D | FACGCE shapes |

Each drill uses the current tuning, except levels that name one: Intervals L4 and L5 play in standard, where the B string shift is. Drill levels unlock when the matching lesson is completed.

### Jam mode

- Pick **root** (12), **scale** (all `ScaleId`s), **tuning**, **position** (all / box 1 to 5 / 3NPS area).
- Neck shows only allowed notes, degree colored, root as square marker. Labels: names / degrees / none.
- **Chord strip**: diatonic chords for that key; tapping one highlights its chord tones on the neck (others dim).
- Tap a note to hear it; long-press a chord to strum it.
- Landscape-first, full-width neck, frets 0 to 15 (24 on scroll).
- Presets: "E minor pent", "A natural minor", "D Phrygian (drop D)", "F major (FACGCE)".

---


---

## 10. Testing strategy

Every sub-feature in section 12 lists which suites it adds tests to. Tests are written first (red), then the code (green).

### Suites

| Suite | Tool | Where | Runs in | Use for |
|---|---|---|---|---|
| **unit** | Vitest, Node env | `src/**/*.test.ts` | `check` | `theory`, `engine`, `storage`, generators, stores. Pure logic, fast, lots of them. |
| **prop** | fast-check + `@fast-check/vitest` | `src/**/*.prop.test.ts` | `check` | Invariants of theory math and generators (see below). Failing seeds get pinned as regular unit tests. |
| **component** | Vitest Browser Mode (Playwright provider, Chromium) + `vitest-browser-react` | `src/**/*.browser.test.tsx` | `check` | Fretboard, question UIs, lesson player. Real browser, so SVG layout, pointer events and matchMedia behave for real. Simple logic-only components can use jsdom. |
| **content** | `scripts/content-check.ts` (zod) | `content/**` | `check` | Lesson schema, generator ids, word limits, visuals per card. |
| **e2e** | Playwright | `e2e/*.spec.ts` | `check:full`, CI | Whole flows on the built app (`vite preview`). Projects: iPhone portrait, iPhone landscape, Pixel portrait. |
| **visual** | Playwright `toHaveScreenshot` | `e2e/visual/` | CI only | Key screens and the fretboard. Baselines generated on Linux in CI (fonts differ per OS); animations disabled. |
| **a11y** | `@axe-core/playwright` | `e2e/a11y.spec.ts` | `check:full` | One scan per main screen, tags wcag2a/wcag2aa, zero violations. |
| **offline** | Playwright, separate project with service workers allowed | `e2e/offline.spec.ts` | `check:full` | Load, wait for SW control, `context.setOffline(true)`, reload, everything still works. Other projects set `serviceWorkers: 'block'`. |
| **perf** | Lighthouse CI (`lhci autorun`) | `lighthouserc.json` | CI | Budgets: performance >= 90, a11y >= 95, best-practices >= 95, LCP < 2.5 s, JS < 250 KB gz first load. (Lighthouse 12 dropped the PWA category; installability is checked in e2e.) |
| **mutation** | Stryker + vitest runner | `stryker.conf.json` | `/ship-commit` when `theory`/`engine` changed, weekly in CI | Proves the unit tests actually catch bugs. Node tests only (Stryker doesn't support Browser Mode). Break threshold 75%. |

### Scripts

```
test:unit        vitest run --project unit
test:component   vitest run --project component
test:perf        vitest run --project perf   (frame-budget tests, no coverage)
test:e2e         playwright test
test:mutation    stryker run
content:check    tsx scripts/content-check.ts
check            typecheck + lint + test:unit and test:component (with coverage) + test:perf + content:check
check:full       check + build + test:e2e (incl. a11y, offline) + lhci
```

### Rules

- **Coverage** (v8): global lines 85 / branches 80; `src/theory/**` and `src/engine/**` 95 / 90. Thresholds only ever go up.
- **Audio** is mocked at our own `AudioEngine` interface (`vi.mock('src/audio')`), never at Tone internals. One e2e test checks the real AudioContext reaches `running` after a tap.
- **Time**: streak, hearts and SRS tests use `vi.useFakeTimers()` + `vi.setSystemTime()`, and run with `TZ=America/Bogota` and a second TZ in CI to catch midnight bugs. Include DST edges.
- **Storage**: `localStorage.clear()` and store resets in `beforeEach`; quota errors simulated with `vi.spyOn(Storage.prototype, 'setItem')`.
- **Determinism**: generators take a seeded RNG; tests pass a fixed seed. No `Math.random()` outside `src/engine/rng.ts`.
- **Anti-gaming** (checked by `/ship-commit`): no `.only`/`.skip`/`.todo` committed, test count never drops without an explanation in the commit, no edits to thresholds or test config to make things pass, no `expect(true)` style asserts, snapshots only updated deliberately.

### Property ideas for `prop`

- transpose(n) then transpose(-n) returns the original note; transpose(12) keeps the pitch class.
- `noteAt(tuning, positionsOf(pc)[i]).pc` equals `pc` for every tuning and range.
- interval inversion twice is identity; interval + inversion = 12 semitones.
- every major/minor scale has 7 distinct letters; pentatonic has 5 notes; all spelled without mixing sharps and flats.
- every diatonic triad's notes are in the key's scale.
- every generated question's answer is valid according to `src/theory` (for random seed, params, tuning).
- SRS: box always in 0..5, due date never in the past after a correct answer.

---

## 11. Dev workflow and Claude Code setup

The starter kit (in the project files, folder `open-strings-kit/`) is copied into the repo in F0.3:

```
CLAUDE.md
lefthook.yml
.claude/settings.json              hooks (below)
.claude/skills/feature-start/SKILL.md
.claude/skills/ship-commit/SKILL.md
.claude/skills/humanizer/SKILL.md  removes AI writing patterns from anything Federico reads
.claude/agents/spec-reviewer.md    does the diff meet the plan boxes?
.claude/agents/bug-hunter.md       correctness, edge cases, tuning/offline/rotation bugs
.claude/agents/test-auditor.md     test quality and tampering
.claude/agents/ux-reviewer.md      mobile UX, a11y, design tokens
.claude/agents/theory-reviewer.md  musical correctness of code and lessons
scripts/claude/feature-gate.sh     Stop hook: blocks finishing with open boxes
scripts/claude/bash-guard.sh       PreToolUse hook: blocks --no-verify, force push, branch creation
scripts/claude/secret-guard.mjs    PreToolUse hook: blocks writing secrets, keys or real emails/phones
scripts/claude/format-on-edit.sh   PostToolUse hook: Prettier on the edited file
```

### Why it's shaped like this (from the research)

- **A written definition of done + a fresh session per feature** is the recommended way to use Claude Code. This plan is that definition; `/clear` between features.
- **Give the agent a check it can't talk its way past.** Prompts saying "don't stop until done" are weak. A Stop hook that exits 2 while boxes are open is enforced by the tool. It is capped at 8 blocks in a row, and the skill can write `.claude/state/blocked` with a reason to stop honestly and ask you.
- **Red/green TDD**: tests first, confirm they fail, then implement. A test that never failed proves nothing.
- **Independent review beats self-review**: fresh subagents with read-only tools aren't biased by the reasoning that wrote the code. Several focused reviewers in parallel, then a verify step that drops low-confidence findings (reviewers asked to find problems always find something), then fix only confirmed ones, each with a failing test first.
- **Agents game tests** (skip, delete, weaken asserts, edit config). `/ship-commit` diffs the tests for that, and Stryker catches tests that pass no matter what.
- **Solo trunk-based**: small commits straight to `main`, same checks locally (Lefthook pre-push) as in CI, deploy gated on green CI, broken main fixed by `git revert` + push, never by rewriting history.

### Hooks (`.claude/settings.json`)

| Event | What | Why |
|---|---|---|
| `Stop` | `feature-gate.sh`: if `.claude/state/current-feature` is set and that ID has unchecked boxes in `docs/PLAN.md`, exit 2 with the list | "Only finish once the boxes are ticked", enforced |
| `PreToolUse` (Bash, PowerShell) | `bash-guard.sh`: block `--no-verify`, `push --force`, `git checkout -b`/`switch -c`; block shell access to `.env*` (not `.env.example`), key files, `secrets/`, and env dumps (`printenv`, `env`, `Get-ChildItem Env:`) | Keeps hooks and trunk-only flow intact |
| `PreToolUse` (Edit/Write/MultiEdit/NotebookEdit) | `secret-guard.mjs` (Node, no jq): block edits to `.env*`/key files and new text with API keys, tokens, private keys, real emails or phone numbers; also runs `gitleaks stdin` when installed. A `gitleaks:allow` comment on a line marks a false positive (both tools honor it) | Secrets and personal data never reach a file |
| `PostToolUse` (Edit/Write) | `format-on-edit.sh`: Prettier on the edited file (Node parses the JSON, no jq) | Formatting never shows up in review |

`settings.json` also has `permissions.deny` rules so Claude can't read or edit `.env*`, `*.pem`, `*.key`, `id_rsa*`, `secrets/**`, or dump the environment (`printenv`, `env`).

### Git hooks (`lefthook.yml`)

- pre-commit (< 10 s): ESLint + Prettier on staged files, gitleaks secret scan (`gitleaks git --pre-commit --staged`). gitleaks is required: the hook fails if it's missing.
- pre-push: gitleaks on the commits being pushed, then `npm run check`.
- pre-push (~1 to 2 min): `npm run check`.
- Commits follow Conventional Commits with the feature ID: `feat(F3.2): degree-colored markers`.

### CI (`.github/workflows`)

- `ci-deploy.yml` on push to `main`: install, Playwright browsers, `check`, build, e2e (+visual, a11y, offline), Lighthouse CI, then deploy to Pages (`configure-pages`, `upload-pages-artifact` with `./dist`, `deploy-pages`; permissions `contents: read`, `pages: write`, `id-token: write`). Uploads the Playwright report when it fails.
- `mutation.yml`: weekly schedule + manual dispatch, Stryker on `src/theory` and `src/engine`.
- Secret scan: a `secrets` job in `ci-deploy.yml` (`actions/checkout` with `fetch-depth: 0`, then `gitleaks/gitleaks-action@v3`, no license needed for a personal account); deploy depends on it. GitHub secret scanning + push protection are on in the repo settings.

---

## 12. Build plan

Milestone A (usable on phone before the trip): **F0 to F10 + C1 to C3**. Everything after that is nice to have, buildable from the laptop.

| Feature | Sub-features |
|---|---|
| F0 Foundation | F0.1 to F0.4 |
| F1 Theory core | F1.1 to F1.6 |
| F2 Design system + shell | F2.1 to F2.3 |
| F3 Fretboard | F3.1 to F3.5 |
| F4 Audio | F4.1 to F4.4 |
| F5 Storage + settings | F5.1 to F5.3 |
| F6 Questions | F6.1 to F6.5 |
| F7 Lesson player | F7.1 to F7.3 |
| F8 Content pipeline | F8.1 to F8.3 |
| F9 Learn path | F9.1 to F9.2 |
| F10 Gamification | F10.1 to F10.3 |
| F11 Practice | F11.1 to F11.2 |
| F12 Spaced repetition | F12.1 to F12.3 |
| F13 Jam mode | F13.1 to F13.2 |
| F14 Tunings everywhere | F14.1 |
| F15 PWA + polish | F15.1 to F15.3 |
| F16 Frontend refresh | F16.1 to F16.7 |
| C1 to C12 Content units | section 13 |

### F0. Foundation

#### F0.1 Scaffold and tooling
Status: shipped · Read: sections 2, 3

**Tasks**
- [x] Vite + React + TypeScript (strict, `noUncheckedIndexedAccess`), latest versions pinned (TypeScript stays on 6.0.x until typescript-eslint supports 7)
- [x] Tailwind CSS 4, React Router (HashRouter), Zustand
- [x] ESLint (typescript-eslint, react-hooks, jsx-a11y) + Prettier
- [x] Folder skeleton from section 3 with `index.ts` barrels; import boundary rule (`theory` imports nothing from the app) enforced by ESLint `no-restricted-imports`
- [x] Vite `base: '/open-strings/'`; placeholder home on the dark background

**Tests**
- [x] unit: one smoke test so the runner is wired
- [x] lint: a deliberate boundary violation in a fixture is reported (then removed)

**Done when**
- [x] **You:** `npm run dev -- --host` shows the placeholder on your phone over LAN
- [x] `npm run typecheck && npm run lint` clean on a fresh clone

#### F0.2 Test harness
Status: shipped · Read: section 10

**Tasks**
- [x] Vitest workspace with `unit` (node) and `component` (browser mode, Playwright Chromium) projects; v8 coverage with the thresholds from section 10
- [x] fast-check + `@fast-check/vitest`
- [x] Playwright config: projects iPhone portrait, iPhone landscape, Pixel portrait (SW blocked), plus `offline` project (SW allowed); `webServer` = `vite build && vite preview`
- [x] `@axe-core/playwright`, `lighthouserc.json` with budgets, Stryker config for `src/theory` + `src/engine`
- [x] `src/engine/rng.ts` seeded RNG; ESLint bans `Math.random` elsewhere
- [x] All scripts from section 10 (`check`, `check:full`, `test:*`, `content:check` stub)

**Tests**
- [x] unit + prop: example tests for rng (same seed = same sequence)
- [x] component: a trivial component renders in the real browser
- [x] e2e: placeholder home loads in all 3 device projects; axe has zero violations
- [x] mutation: Stryker runs on rng and reports a score

**Done when**
- [x] `npm run check` passes in under ~1 minute
- [x] `npm run check:full` passes locally

#### F0.3 Claude Code kit
Status: shipped · Read: section 11

**Tasks**
- [x] Copy `open-strings-kit/` contents into the repo (CLAUDE.md, `.claude/`, `scripts/claude/`, `lefthook.yml`); `chmod +x scripts/claude/*.sh`
- [x] Copy this plan to `docs/PLAN.md`
- [x] `.claude/state/` in `.gitignore`
- [x] Install Lefthook (`npx lefthook install`); gitleaks runs in pre-commit and pre-push and is required (hook fails with an install hint if missing)
- [x] `secret-guard.mjs` PreToolUse hook and `permissions.deny` rules for secret files in `.claude/settings.json`
- [x] **You:** install gitleaks (`winget install Gitleaks.Gitleaks`)

**Tests**
- [x] script: with `.claude/state/current-feature` = `F0.3` and one open box, `scripts/claude/feature-gate.sh < /dev/null` exits 2 and lists the box; with all ticked it exits 0
- [x] script: `bash-guard.sh` blocks `git commit --no-verify` and `git push --force`, with and without jq installed
- [x] script: `bash-guard.sh` blocks `cat .env`, `Get-Content .\.env`, `cat secrets/x`, `printenv`; allows `cat .env.example` and `node -e "process.env.X"`
- [x] script: `secret-guard.mjs` exits 2 for a Write containing a fake AWS key, a real-looking email, a `+57` phone number, or a path `.env`; exits 0 for `user@example.com`, `.env.example`, fret/MIDI number arrays, and a line with a `gitleaks:allow` comment
- [x] git: a staged file with a fake token is blocked by pre-commit gitleaks

**Done when**
- [x] `/feature-start` and `/ship-commit` show up as slash commands
- [x] A commit with a lint error is blocked by pre-commit

#### F0.4 CI/CD to GitHub Pages
Status: shipped · Read: section 11 (CI)

**Tasks**
- [x] `ci-deploy.yml`: check, build, e2e, lhci, deploy (gated), Playwright report artifact on failure
- [x] `mutation.yml`: weekly + manual
- [x] `secrets` job (gitleaks-action, full history); deploy needs it
- [x] **You:** enable GitHub secret scanning + push protection (repo Settings > Advanced Security)
- [x] Note in README: Pages source = GitHub Actions

**Tests**
- [x] CI: a pushed commit runs every job; deploy runs only after all pass

**Done when**
- [x] App is live at `https://<user>.github.io/open-strings/` and a hash route survives refresh
- [x] A deliberately failing test blocks deploy (then reverted)

---

### F1. Theory core
Pure TS in `src/theory`, no React. Wrap `tonal` for spelling; our own code for guitar logic.

#### F1.1 Notes and pitch
Status: shipped · Read: section 4

**Tasks**
- [x] `Note`/`PitchClass` types, parse/format (`"F#3"`), midi number, transpose, pitch-class compare, enharmonic equivalence
- [x] Spelling helper: choose sharps/flats by key context or `accidentals` setting

**Tests**
- [x] unit: table tests for parse/format, midi of E2/A4/C6, enharmonics (C#=Db, E#=F)
- [x] prop: transpose round-trip; transpose(12) keeps pitch class

**Done when**
- [x] 95% coverage on the module, mutation score >= 75%

#### F1.2 Intervals
Status: shipped

**Tasks**
- [x] Interval names m2 to P8 (plus tritone), semitones, quality, `intervalBetween(a, b)`, `transposeBy(note, interval)`, inversion

**Tests**
- [x] unit: all 13 intervals from C and from F#; spelling (C to E is M3, C to Fb is d4)
- [x] prop: inversion twice = identity; interval + inversion = 12

**Done when**
- [x] Coverage and mutation thresholds met

#### F1.3 Scales and degrees
Status: shipped

**Tasks**
- [x] All `ScaleId`s from section 4 with formulas; `scaleNotes(root, id)`, `degreeOf(note, root, id)`, degree labels (1, b3, #4...)

**Tests**
- [x] unit: C, G, D, F, Bb major spelled correctly (Bb never A#); A minor, E phrygian, A harmonic minor
- [x] prop: 7-note scales have 7 distinct letters; no mixed sharps/flats in major/minor

**Done when**
- [x] Every scale for all 12 roots matches tonal's output (generated table test)

#### F1.4 Chords and keys
Status: shipped

**Tasks**
- [x] Chord qualities from section 4; `chordNotes(root, quality)`
- [x] Keys: diatonic triads + 7ths, roman numerals, key signature (count + accidentals), relative major/minor, circle of fifths order, borrowed bVI/bVII

**Tests**
- [x] unit: diatonic chords for all 12 major and minor keys (generated table), numerals, signatures
- [x] prop: every diatonic triad's notes are in the key's scale

**Done when**
- [x] Coverage and mutation thresholds met

#### F1.5 Tunings and fret math
Status: shipped

**Tasks**
- [x] Tunings: standard E2 A2 D3 G3 B3 E4, dropD D2 A2 D3 G3 B3 E4, facgce F2 A2 C3 G3 C4 E4 (string 6 = lowest, string 1 = highest)
- [x] `noteAt(tuning, {string, fret})`, `positionsOf(pc, tuning, [from, to])`, `octavePositions`

**Tests**
- [x] unit: `positionsOf('C', standard, [0,12])` = s6f8, s5f3, s4f10, s3f5, s2f1, s1f8; same idea for dropD and FACGCE
- [x] prop: `noteAt(t, p).pc` equals the searched pc for every result, every tuning

**Done when**
- [x] Coverage and mutation thresholds met

#### F1.6 Shapes
Status: shipped

**Tasks**
- [x] Computed (not hardcoded) shapes: 5 pentatonic boxes, major/minor scale shapes rooted on strings 6 and 5, 3-notes-per-string areas, power chord, octave, interval shapes
- [x] Works in any tuning (FACGCE shapes differ; that's expected)

**Tests**
- [x] unit: standard-tuning box 1 of A minor pent = known positions; each box spans <= 5 frets
- [x] prop: every shape note belongs to the scale; the 5 boxes together cover every scale note in frets 0 to 15

**Done when**
- [x] Coverage and mutation thresholds met

---

### F2. Design system and app shell

#### F2.1 Tokens
Status: shipped · Read: section 7

**Tasks**
- [x] CSS variables for every token and degree color; Tailwind 4 theme mapped to them
- [x] `degreeColor(degree)` helper shared by UI and diagrams
- [x] ESLint/stylelint rule or test that bans raw hex outside `tokens.css`

**Tests**
- [x] unit: `degreeColor` maps 1, b3, 3, 5, b7, 7, b5, others correctly
- [x] unit: repo scan finds no hex literals outside the tokens file

**Done when**
- [x] Text/background pairs meet WCAG AA contrast (checked in test)

#### F2.2 UI primitives
Status: shipped

**Tasks**
- [x] Button, IconButton, Card, Chip, ProgressBar, HeartBar, XpBadge, StreakFlame, Sheet, Toast; `reduceMotion` respected
- [x] `#/dev/ui` showcase with every state

**Tests**
- [x] component: each primitive renders its states; Button/Sheet keyboard and focus behavior
- [x] a11y: showcase page zero axe violations
- [x] visual: showcase baseline screenshot

**Done when**
- [x] All tap targets >= 44 px (asserted in component tests)

#### F2.3 App shell
Status: shipped

**Tasks**
- [x] Bottom tab bar (Learn, Practice, Jam, Profile), routes, placeholder screens
- [x] Safe-area insets, `useOrientation` hook, tab bar hidden in landscape on Jam

**Tests**
- [x] component: tab navigation changes route and active state
- [x] e2e: navigate all tabs in portrait and landscape projects; no horizontal overflow at 390 px

**Done when**
- [x] **You:** looks right on your actual phone (note the device) (checked on a Pixel 7 Pro in Chrome, 2026-12-06)

---

### F3. Fretboard

#### F3.1 Static render
Status: shipped · Read: section 7 (Fretboard component)

**Tasks**
- [x] SVG: nut left, high e on top, string thickness by gauge, fret wires, inlays (3, 5, 7, 9, 12 double, 15...24), fret numbers, open-string labels from tuning
- [x] Fret widths slightly decreasing, never under 44 px

**Tests**
- [x] component: correct number of strings/frets for `fretRange`; open labels change with tuning
- [x] visual: standard 0 to 12, FACGCE 0 to 5

**Done when**
- [x] `#/dev/fretboard` playground renders with tuning/range controls

#### F3.2 Markers
Status: shipped

**Tasks**
- [x] Markers with degree color, root as rounded square, variants filled/ghost/outline, pulse, optional label (name/degree/none)

**Tests**
- [x] component: root renders a square, others circles; labels follow the setting
- [x] visual: A minor pentatonic box 1 with degree colors

**Done when**
- [x] Root is distinguishable in grayscale (screenshot check)

#### F3.3 Interaction
Status: shipped

**Tasks**
- [x] `onTap({string, fret})`, whole fret cell is the hit area, pressed state, optional multi-select

**Tests**
- [x] component: tapping each cell corner returns the right position (real pointer events)
- [x] e2e: tap targets work in iPhone portrait and landscape

**Done when**
- [x] **You:** no mis-taps between adjacent strings on your phone (Federico checked on his phone, 2026-12-06)

#### F3.4 Responsive windowing
Status: shipped

**Tasks**
- [x] Portrait: auto-fit a 5 to 7 fret window to `fretRange`, swipe to pan, mini-map strip
- [x] Landscape: 0 to 12 (15 if fits) without scroll; 24 frets via scroll

**Tests**
- [x] unit: window-fitting function for ranges and widths
- [x] e2e: portrait shows the requested range; landscape shows 0 to 12 with no scroll
- [x] perf: rendering 24 frets with 40 markers stays under one frame budget in a browser test

**Done when**
- [x] Rotating (viewport switch in e2e) keeps the same fret in view

#### F3.5 Vertical view
Status: shipped · Read: section 7 (Fretboard component)

**Tasks**
- [x] `orientation: 'horizontal' | 'vertical'` prop. Vertical puts the nut on top and low E on the left, like a chord chart; markers, taps, inlays, fret numbers and the highlight work the same
- [x] Portrait: a 44 px button on the board switches between horizontal and vertical. It shows only when the range doesn't fit without panning

**Tests**
- [x] component: vertical renders the same strings, frets and markers; tapping each cell corner returns the right position
- [x] e2e: in iPhone portrait, 0 to 12 vertical has no horizontal scroll, and the button switches both ways
- [x] visual: standard 0 to 12 vertical, A minor pentatonic box 1 vertical

**Done when**
- [x] **You:** 0 to 12 is easier to read vertical than panning horizontally on your phone (Federico checked on his phone, 2026-12-06)

---

### F4. Audio

#### F4.1 Samples and attribution
Status: shipped · Read: section 6

**Tasks**
- [x] Download tonejs-instruments `guitar-electric` mp3s (C#2 to C6, 17 files) into `public/samples/guitar-electric/`
- [x] `public/samples/ATTRIBUTION.md` and an exported attribution string (CC BY 3.0, source Karoryfer)

**Tests**
- [x] unit: sample map file list matches the files on disk

**Done when**
- [x] Total sample size noted in the box (expected under ~2 MB): 17 files, 1,745,832 bytes (about 1.7 MB)

#### F4.2 Audio engine
Status: shipped

**Tasks**
- [x] `AudioEngine` interface and `ToneSamplerEngine` (urls map, light reverb, short release), lazy `Tone.start()` on first gesture
- [x] `useAudio` hook; no-op engine when sound is off

**Tests**
- [x] unit: note-to-sample URL mapping, engine state transitions (with mocked Tone)
- [x] e2e: after a tap, AudioContext state is `running`

**Done when**
- [ ] **You:** open strings of all 3 tunings sound in tune against a tuner app

#### F4.3 Wiring and audition page
Status: shipped

**Tasks**
- [x] Fretboard taps play notes when sound is on
- [x] `#/dev/audio`: open strings per tuning, chromatic run E2 to E6, A/B against smplr Soundfont `electric_guitar_clean` (MusyngKite)
- [x] Settings hint about the iPhone silent switch

**Tests**
- [x] component: tapping a fret calls `playNote` with the right note (mock engine), for each tuning

**Done when**
- [x] **You:** pick the sound on your phone; write the choice here (Federico, 2026-12-06: both sound good. The self-hosted electric samples stay the default: they work offline and only need a credit)

#### F4.4 Distorted tone
Status: shipped · Read: section 6

**Tasks**
- [x] Voices on `ToneSamplerEngine`: clean, crunch and high gain. Crunch and high gain run the clean samples through drive, an amp-style filter and a level trim before the reverb. Switching voice keeps the loaded samples
- [x] `#/dev/audio`: crunch and high gain next to smplr Soundfont `distortion_guitar` and `overdriven_guitar` (MusyngKite and FluidR3_GM), plus power chord buttons (E5, A5, D5 from `src/theory`)

**Tests**
- [x] unit: each voice builds its chain once, and switching connects the sampler to that chain only (mocked Tone)
- [x] component: the audition page plays each candidate through the right engine and voice; power chords play their notes

**Done when**
- [x] Crunch and high gain peak within 3 dB of clean on the same note (measured in Chromium): on E2, crunch +0.2 dB and high gain +0.4 dB; on the E5 chord, -0.2 dB and -0.8 dB
- [x] **You:** pick the distorted sound on your phone; write the choice here (Federico, 2026-12-06: high gain and the FluidR3 overdrive sound best. The app offers three sounds: the clean electric samples, high gain and overdrive. Overdrive is a bit quiet, so it needs a level boost)

---

### F5. Storage and settings

#### F5.1 Adapter, repositories, migrations
Status: shipped · Read: section 4 (storage)

**Tasks**
- [x] Async `StorageAdapter`, `LocalStorageAdapter`, namespaced keys
- [x] `ProgressRepo`, `SrsRepo`, `SettingsRepo`, `AttemptLog` (UUIDs, cap 5,000), `updatedAt` everywhere
- [x] `schemaVersion` + `migrations/`

**Tests**
- [x] unit: defaults on empty storage, corrupt JSON falls back, quota error handled, v0 fixture migrates to v1, attempt log cap
- [x] lint: no `localStorage` outside the adapter (ESLint rule)

**Done when**
- [x] Coverage thresholds met

#### F5.2 Stores
Status: shipped

**Tasks**
- [x] Zustand stores hydrated from repos, write-through on change, hydration gate in the app shell

**Tests**
- [x] unit: store actions persist and rehydrate (reset stores in `beforeEach`)

**Done when**
- [x] Reload keeps state (e2e)

#### F5.3 Settings UI and backup
Status: shipped

**Tasks**
- [x] Profile > Settings with every `Settings` field + daily goal
- [x] Guitar sound picker: the fretboard and lessons play the chosen voice
- [x] Self-host the FluidR3_GM `overdriven_guitar` soundfont with its CC BY 3.0 credit, and raise its level to within 3 dB of clean on the same note
- [x] Export JSON, import JSON (validated with zod), confirmed reset

**Tests**
- [x] unit: export then import round-trips exactly; invalid import rejected with message
- [x] e2e: change tuning, reload, Fretboard playground shows the new tuning
- [x] a11y: settings screen

**Done when**
- [x] **You:** export file downloads on your phone (Federico checked on his phone, 2026-12-06: export, import and reset all work)

---

### F6. Questions

#### F6.1 Model, registry, note generators
Status: shipped · Read: sections 4, 8, 9

**Tasks**
- [x] `Question` model, generator registry, `(params, tuning, rng, difficulty) => Question`
- [x] Generators: `findNote` (multi-answer), `nameNote`, `alphabetStep`, `enharmonic`, `findOctave`

**Tests**
- [x] unit: each generator with fixed seeds, all 3 tunings
- [x] prop: generated answers always valid per `src/theory`; params respected (strings, frets, naturalsOnly)

**Done when**
- [x] Difficulty 1 to 5 maps to the drill table for these generators

#### F6.2 Interval and scale generators
Status: shipped

**Tasks**
- [x] `buildInterval`, `nameInterval`, `completeScale`, `spellScale`, `scaleDegree`

**Tests**
- [x] unit + prop: as F6.1, including B-string crossing cases

**Done when**
- [x] Coverage and mutation thresholds met

#### F6.3 Chord, key, shape and authored questions
Status: shipped

**Tasks**
- [x] `spellChord`, `keyQuestion`, `keyFromNotes`, `placeShape`, `multipleChoice` (static, from content)

**Tests**
- [x] unit + prop: as F6.1; `keyFromNotes` never returns a key missing a given note

**Done when**
- [x] Coverage and mutation thresholds met

#### F6.4 Question UIs and feedback
Status: shipped

**Tasks**
- [x] One component per question type in `src/quiz`; answer checking; correct = green pulse + note sound, wrong = shake + show correct answer
- [x] One-handed layout at 390 px, check button pinned bottom

**Tests**
- [x] component: each type, right and wrong answer paths, multi-answer partial isn't counted correct
- [x] a11y: each type screen-reader labelled
- [x] visual: one screenshot per type

**Done when**
- [x] Every type playable in `#/dev/quiz`

#### F6.5 Quiz playground
Status: shipped

**Tasks**
- [x] `#/dev/quiz`: pick generator, JSON params, seed, tuning, difficulty; regenerate

**Tests**
- [x] e2e: playground generates and answers one question of each type

**Done when**
- [x] Dev routes excluded from production nav (still reachable by URL)

---

### F7. Lesson player

#### F7.1 Session logic
Status: shipped · Read: sections 3 (flows), 5

**Tasks**
- [x] Pure state machine: cards, quiz queue from `QuizSpec`, wrong answers re-queued, hearts, refill round at 0 hearts (+1 per correct, resume at >= 3), results

**Tests**
- [x] unit: re-queue order, hearts never below 0, refill always reachable, lesson always completable
- [x] prop: random answer sequences always terminate with every question answered correctly once

**Done when**
- [x] Mutation score >= 75% on the state machine

#### F7.2 Cards UI
Status: shipped

**Tasks**
- [x] Swipe or Next between cards, progress bar, quit with confirm

**Tests**
- [x] component: swipe and button navigation, quit confirm

**Done when**
- [x] Works with a fixture lesson

#### F7.3 Quiz flow, results, persistence
Status: shipped

**Tasks**
- [x] Quiz screens via F6 components, HeartBar, refill round screen, results (XP, accuracy, time)
- [x] Attempts logged, SRS items created per `srsTags`, completion saved
- [x] State survives rotation

**Tests**
- [x] e2e: complete the fixture lesson with mistakes, hit 0 hearts, refill, finish; results saved after reload
- [x] e2e: rotate mid-quiz keeps position

**Done when**
- [x] No path leaves you stuck (bug-hunter confirms)

---

### F8. Content pipeline

#### F8.1 MDX, schema, loader
Status: shipped · Read: section 8

**Tasks**
- [x] `@mdx-js/rollup` with frontmatter; zod schemas for lesson and `unit.yaml`
- [x] Content registry with per-unit code splitting; `<Card>` component; optional `tuning` override in frontmatter

**Tests**
- [x] unit: schema accepts the section 8 example, rejects bad ones
- [x] e2e: first-load bundle excludes lesson content (check network)

**Done when**
- [x] Fixture lesson from F7 moved to MDX and still plays

#### F8.2 Diagram components
Status: shipped · Read: section 7 (diagram components)

**Tasks**
- [x] `NoteRing`, `StepPattern`, `IntervalShape`, `ScaleShape`, `ChordBox`, `PowerChord`, `PianoStrip`, `CircleOfFifths`, `DegreeRow`, `Tab`, `Callout`, `PlayButton`; positions computed from `src/theory`
- [x] `#/dev/diagrams` gallery

**Tests**
- [x] component: each diagram renders with valid and invalid props (invalid shows an error box in dev)
- [x] visual: gallery screenshot

**Done when**
- [x] No diagram accepts hand-typed fret positions for scales/chords

#### F8.3 Content check
Status: shipped

**Tasks**
- [x] `scripts/content-check.ts`: schema, generator ids + params, unique ids, contiguous order, visual on every card, <= 50 words per card, checkpoint per unit

**Tests**
- [x] unit: one failing fixture per rule

**Done when**
- [x] `content:check` is part of `npm run check`; content track (section 13) can start

---

### F9. Learn path

#### F9.1 Unlock logic
Status: shipped · Read: sections 5, 9

**Tasks**
- [x] Pure `lessonState(progress, content)`: locked, available, current, completed; checkpoint gates the next unit; replay at half XP

**Tests**
- [x] unit: fresh user, mid-unit, checkpoint gating, new content added after completion
- [x] prop: exactly one `current` lesson unless everything is done

**Done when**
- [x] Coverage thresholds met

#### F9.2 Path UI
Status: shipped

**Tasks**
- [x] Vertical path with unit headers (color, progress), lesson nodes, auto-scroll to current, pinned Start button, message on locked tap

**Tests**
- [x] component: node states render; Start opens the current lesson
- [x] e2e: finish lesson 1.1, lesson 1.2 unlocks
- [x] a11y + visual: Learn tab

**Done when**
- [ ] **You:** smooth scroll with all 78 nodes on your phone

---

### F10. Gamification

#### F10.1 Rules engine
Status: shipped · Read: section 5

**Tasks**
- [x] Pure XP, daily goal, streak with freezes (earn 1 per 7 days, max 2, auto-use), daily heart refill; local-time day keys

**Tests**
- [x] unit (fake timers): crossing midnight, missed 1 day with/without freeze, DST change, two time zones
- [x] prop: streak never negative; longest >= current

**Done when**
- [x] Mutation score >= 75%

#### F10.2 UI and celebrations
Status: shipped

**Tasks**
- [x] Goal ring and streak flame in Learn header; celebrations on lesson, unit, streak 7/30/100; `reduceMotion` respected

**Tests**
- [x] component: ring progress, reduced-motion skips animation
- [x] visual: header states

**Done when**
- [x] Wired into lesson player

#### F10.3 Profile stats
Status: shipped

**Tasks**
- [x] Streak, longest, 30-day XP bars, lessons done, accuracy by question type

**Tests**
- [x] unit: stats derived from the attempt log
- [x] a11y: Profile screen

**Done when**
- [x] Numbers match a seeded attempt log fixture

---

### F11. Practice

#### F11.1 Drill config and level locks
Status: shipped · Read: section 9 (drill table)

**Tasks**
- [x] One config file: drills, levels, generator + params per level, unlocking lesson per level

**Tests**
- [x] unit: every drill x level x tuning generates 50 valid questions (seeded)
- [x] unit: lock state follows completed lessons

**Done when**
- [x] Config validated by zod at build

#### F11.2 Practice UI
Status: shipped

**Tasks**
- [x] Drill cards, level picker, 20-question or endless, tuning badge, no hearts, 1 XP per correct, results; attempts + SRS updated

**Tests**
- [x] e2e: run a level-1 find-note drill to the end; XP increases
- [x] a11y + visual: Practice tab

**Done when**
- [x] Endless mode exits anytime with stats saved
- [x] Practice XP goes through `awardXp` (goal ring, streak, celebrations)

---

### F12. Spaced repetition

#### F12.1 Scheduler
Status: shipped · Read: section 5 (SRS)

**Tasks**
- [x] `Scheduler` interface + Leitner implementation (boxes, intervals, fast-answer skip)

**Tests**
- [x] unit (fake timers): promotion, demotion, skip, due calculation
- [x] prop: box in 0..5; after a correct answer, due is in the future

**Done when**
- [x] Mutation score >= 75%

#### F12.2 Item to question mapping
Status: shipped

**Tasks**
- [x] Tuning-scoped item ids (`note:facgce:s6f5`, `interval:M3`, `key:G:IV`), parse id back to a generator call

**Tests**
- [x] prop: id round-trips; every item kind yields a valid question

**Done when**
- [x] Lesson player creates items with these ids

#### F12.3 Review UI and refill
Status: shipped

**Tasks**
- [x] Review card with due count at top of Practice, badge on the tab, session = due items then weakest up to 15
- [x] Lesson refill round draws from SRS

**Tests**
- [x] e2e: seed due items, review them, count drops after reload

**Done when**
- [x] Due badge correct after reload

---

### F13. Jam mode

#### F13.1 Scale map
Status: shipped · Read: section 9 (Jam mode)

**Tasks**
- [x] Jam state (root, scale, tuning, position, labels) persisted; full-width Fretboard with only scale notes, degree colors, root squares

**Tests**
- [x] unit: positions for every scale x root x tuning match `src/theory` (generated table)
- [x] visual: E minor pent, D phrygian dropD, F major FACGCE

**Done when**
- [x] Landscape-first layout, portrait fallback

#### F13.2 Controls, chord strip, presets
Status: shipped

**Tasks**
- [x] Bottom-sheet controls; diatonic chord strip (tap highlights chord tones, long-press strums); presets from section 9

**Tests**
- [x] component: chord tap highlights correct tones, others dimmed
- [x] e2e: pick a preset in landscape, tap a note, hear it (engine called)
- [x] a11y: Jam screen

**Done when**
- [ ] **You:** usable one-handed in landscape

---

### F14. Tunings everywhere

#### F14.1 Tuning audit
Status: shipped · Read: sections 4, 8, 9

**Tasks**
- [x] Find and fix every standard-tuning assumption; lesson `tuning` override shows a badge; active tuning visible in Practice and Jam

**Tests**
- [x] e2e: switch to FACGCE, run a find-note drill, answers match FACGCE
- [x] e2e: a dropD lesson uses dropD even when settings say standard, and settings are unchanged after

**Done when**
- [x] bug-hunter finds no remaining hardcoded tuning

---

### F15. PWA and polish

#### F15.1 Offline and updates
Status: shipped · Read: sections 2, 6

**Tasks**
- [x] `vite-plugin-pwa`: manifest (name, theme colors from the tokens, `orientation: any`, scope/start_url match the base path, maskable icons), Workbox precache of shell, lesson chunks and samples
- [x] "New version available" reload toast

**Tests**
- [x] offline: load, wait for SW control, go offline, reload; every tab, a lesson, and audio still work
- [x] e2e: manifest is valid and linked; SW registers

**Done when**
- [ ] **You:** airplane mode test on your phone passes

#### F15.2 Install and About
Status: shipped

**Tasks**
- [x] Install hint (iOS Share > Add to Home Screen, Android prompt); Profile > About with sample attribution and licenses

**Tests**
- [x] component: About shows the attribution string from F4.1

**Done when**
- [ ] **You:** installed on your phone, opens fullscreen in the light theme

#### F15.3 Performance and final pass
Status: shipped

**Tasks**
- [x] Bundle analysis, lazy-load Tone and Jam, image/icon optimization

**Tests**
- [x] perf: Lighthouse CI budgets pass
- [x] e2e: smoke flow (open, one lesson, 3 practice questions, Jam) on all device projects

**Done when**
- [x] All suites green on `main`
- [ ] **You:** mutation workflow green on the shipped commit


### F16. Frontend refresh

Direction A ("Songbook") from the December 2026 UI audit, plus two pieces of direction B: the wood lesson header with the board edge to edge under it on phones, and round chips for note-name answers. Mockups: https://claude.ai/artifact/TPwUsfSgtvF2KQres5LfC7

#### F16.1 Foundation: tokens and shared chrome
Status: shipped · Read: section 7

**Tasks**
- [x] The heading font rule lives in `@layer base`, so `font-*` utilities on a heading win
- [x] Motion tokens in `tokens.css` (`--dur-fast` 120 ms, `--dur-base` 180 ms, `--dur-slow` 250 ms, `--ease-out`, `--ease-spring`); ProgressBar fills with `scaleX` and the Switch thumb moves with `translateX`
- [x] Disabled buttons are drawn in `surface-2`, `muted` and `border`, not faded ink; no letter-spacing on buttons
- [x] Hover styles on buttons, chips, icon buttons, lesson rows, drill cards and tabs, for pointers that can hover
- [x] Chips keep their width in a scrolling row; the Sheet has 6 px corners and side safe-area padding
- [x] Tab screens share one page wrapper (`max-w-xl`, `text-title` h1) and drop the repeated "Open Strings" eyebrow; Jam keeps its full-width neck

**Tests**
- [x] component: a heading with `font-sans` renders in Instrument Sans
- [x] component: ProgressBar and Switch animate `transform`, never `width` or `left`
- [x] component: a disabled primary button has the `surface-2` background
- [x] e2e: no horizontal overflow on the four tabs at 320 and 360 px wide; Learn, Practice and Profile content is at most 576 px wide at 1440x900

**Done when**
- [x] `npm run check:full` green

#### F16.2 Lesson and quiz flow
Status: shipped · Read: section 7, F6.4, F7.3

**Tasks**
- [x] The Check / Continue bar keeps one height; the verdict slides up into the page just above it, so it never covers the answer; the verdict and the bar scroll into view when it shows (phone landscape included)
- [x] The correct pulse is on the picked answer (scale 1.04 at most), not the verdict panel, and never widens the page
- [x] Right and wrong answers are marked with an icon and words, not color alone, in every question type
- [x] The lesson header is `--wood` with an ivory progress string and the hearts; on phones the question's fretboard runs edge to edge under it
- [x] Choices that are all note names show as round note chips (at least 64 px)
- [x] Losing a heart is said in the verdict ("You lost a heart, 3 left") and the emptied heart animates once
- [x] Open-string questions show frets 0 to 3 with the nut and fret numbers

**Tests**
- [x] component: the Continue button sits where Check was, and the verdict does not overlap the question body
- [x] component: a correct answer pulses the picked option and the page stays 390 px wide
- [x] component: after a wrong answer the picked option says "your answer" and the right one says "correct answer", in each type (words on choice rows, screen-reader words on chips and board markers)
- [x] component: note-name choices render as round chips; other choices stay rows
- [x] component: the lesson player announces a lost heart
- [x] e2e: in portrait and landscape, after Check the verdict and Continue are fully on screen

**Done when**
- [ ] **You:** a lesson feels right on your phone, both ways up

#### F16.3 Audio timing
Status: shipped · Read: section 6

**Tasks**
- [x] The first tap or key on a question starts loading the sound, so it is ready by Check
- [x] A note asked for while the sound loads is dropped if it is more than 300 ms old when loading ends
- [x] Sound stops when a question goes away (Continue, quit, end)

**Tests**
- [x] unit: a stale note is dropped and a fresh one plays
- [x] component: leaving a question calls `stopAll`

**Done when**
- [ ] **You:** the first right answer in a lesson sounds on time on your phone

#### F16.4 Keyboard and fretboard scroll
Status: shipped · Read: section 7

**Tasks**
- [x] Keys in lessons and quizzes: 1 to 9 pick an option, Enter checks and continues, Esc asks to quit, arrows move between cards; ignored while typing or on the fretboard
- [x] Option numbers show on devices that can hover
- [x] Scrolling the board moves the minimap thumb with `transform` and re-renders the board only when scrolling stops

**Tests**
- [x] component: 2 then Enter answers with option 2; Enter again continues; Esc opens the quit sheet
- [x] component: keys do nothing while the fretboard has focus
- [x] perf: scrolling the board does not re-render it every frame

**Done when**
- [x] A whole lesson can be played on a laptop without a mouse

#### F16.5 Desktop layout
Status: shipped · Read: section 7

**Tasks**
- [x] On wide screens (1024 px and up) the tab bar becomes a left rail with the app name
- [x] On wide screens Learn shows an "Up next" column with Start, today's goal, the streak and Review
- [x] Lesson card text is capped at about 65 characters a line; diagrams and the neck keep the wider column

**Tests**
- [x] e2e: at 1280x800 the rail is shown and the bottom bar is not; Start works from the Up next column; axe has zero violations

**Done when**
- [x] `npm run check:full` green

#### F16.6 Metadata and page titles
Status: shipped

**Tasks**
- [x] `index.html` has a description, canonical URL, Open Graph and Twitter tags, a 1200x630 share image and a 32 px favicon
- [x] The manifest has an `id`
- [x] Each screen sets the page title ("Practice · Open Strings", the lesson name in a lesson)

**Tests**
- [x] unit: the head tags Vite injects are all there, and the share image URL is absolute
- [x] component: opening a lesson sets the title to its name

**Done when**
- [ ] **You:** a shared link shows the card in a chat app

#### F16.7 Motion and copy polish
Status: shipped · Read: section 7

**Tasks**
- [x] Question enter, card slide, marker pop-in, "+N XP" float, a staggered results screen, Sheet and Toast exits: `transform` and `opacity` only, off when motion is reduced (a toast fades out when its time runs out; Dismiss stays instant)
- [x] "Loading the lesson" shows only after 150 ms
- [x] Plain copy: no mid-dot strings, no "Card 4 of 4" eyebrow, matching verdict words; the unit swatch goes (the unit number carries the header)
- [x] An empty Profile chart says how to fill it

**Tests**
- [x] component: with reduced motion none of the new animations run
- [x] component: the loading text is not shown before 150 ms

**Done when**
- [x] `npm run check:full` green; visual baselines regenerated on purpose


---

## 13. Content track

Starts once F8.3 is shipped. Each unit is a feature you run with `/feature-start C<n>` and ship with `/ship-commit`. The skill writes lessons following sections 7 to 9, and the theory-reviewer subagent checks them before ship.

Every content unit has the same boxes:

#### C1 Unit 1: The musical alphabet
Status: shipped · Read: sections 7, 8, 9 (Unit 1)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [x] **You:** played 2 lessons on your phone and they felt quick (note any changes)

Units C2 to C12 copy this block with their unit number and title:

| ID | Unit |
|---|---|
| C2 | Map the low strings |
| C3 | Map the whole neck |
| C4 | Intervals |
| C5 | Power chords and riffs |
| C6 | The major scale |
| C7 | Keys |
| C8 | Chords and progressions |
| C9 | Pentatonics and blues |
| C10 | Minor keys and modes |
| C11 | Richer chords and alternate tunings |
| C12 | Composing toolkit |

`/feature-start C4` creates the C4 block from the C1 template if it isn't in the file yet, then fills it in. Suggested order: C1 to C3 before the trip (that's weeks of daily practice), then one unit every few days.

#### C2 Unit 2: Map the low strings
Status: shipped · Read: sections 7, 8, 9 (Unit 2)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C3 Unit 3: Map the whole neck
Status: shipped · Read: sections 7, 8, 9 (Unit 3)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C4 Unit 4: Intervals
Status: shipped · Read: sections 7, 8, 9 (Unit 4)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C5 Unit 5: Power chords and riffs
Status: shipped · Read: sections 7, 8, 9 (Unit 5)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C6 Unit 6: The major scale
Status: shipped · Read: sections 7, 8, 9 (Unit 6)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C7 Unit 7: Keys
Status: shipped · Read: sections 7, 8, 9 (Unit 7)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C8 Unit 8: Chords and progressions
Status: shipped · Read: sections 7, 8, 9 (Unit 8)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C9 Unit 9: Pentatonics and blues
Status: shipped · Read: sections 7, 8, 9 (Unit 9)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C10 Unit 10: Minor keys and modes
Status: shipped · Read: sections 7, 8, 9 (Unit 10)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C11 Unit 11: Richer chords and alternate tunings
Status: shipped · Read: sections 7, 8, 9 (Unit 11)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

#### C12 Unit 12: Composing toolkit
Status: shipped · Read: sections 7, 8, 9 (Unit 12)

**Tasks**
- [x] `unit.yaml` + one MDX per lesson in the syllabus table, cards and quiz per the style guide
- [x] Any missing generator or diagram added with its own tests (or flagged to you)
- [x] theory-reviewer subagent pass, confirmed findings fixed

**Tests**
- [x] content: `content:check` passes
- [x] e2e: play the unit's first lesson and checkpoint end to end

**Done when**
- [ ] **You:** played 2 lessons on your phone and they felt quick (note any changes)

---

## 14. Future

### Backend sync (v2)
- Add `SyncAdapter` implementing `StorageAdapter`: local-first writes, background push/pull.
- Merge: union of attempts by UUID; last-write-wins per record by `updatedAt`; recompute derived stats from attempts if conflicts look odd.
- Backend options for a Python person: Supabase (Postgres + auth, generous free tier) or a tiny FastAPI + SQLite on Fly/Render. Auth via magic link or GitHub.
- Ship "export/import JSON" first (already in F5) so nothing is lost before sync exists.

### Ear training (v2)
- Reuses the audio engine and generators: "hear interval, name it", "hear note, find it on the neck" (with a reference note), chord quality by ear (maj/min/dim/sus), "which scale degree is this over a drone".
- New question types with `audioOnly: true`; a new unit inserted after Unit 4 and a Practice drill.
- Later: microphone pitch detection (e.g. `pitchy`) to check notes played on a real guitar.

### Dark mode (v2)
- A dark theme built from the same token names (ebony and rosewood base, cream text, gold accents), chosen by a setting or `prefers-color-scheme`. Degree colors and contrast tests get a dark set.

### Other ideas
- Backing tracks / drone in Jam (root drone + simple drum loop).
- Rhythm unit (subdivisions, palm-mute patterns).
- Left-handed mode (flip the SVG).
- Leaderboard against your past self (weekly XP vs last week).

---


---

## Plan changes

Scope changes agreed with Federico. `/feature-start` adds a row when you approve one.

| Date | ID | Change | Why |
|---|---|---|---|
| 2026-12-05 | F0.3, F0.4, section 11 | Added secret-guard hook, deny rules for secret files, required gitleaks (pre-commit + pre-push), CI secret scan, GitHub push protection; bash-guard falls back to Node when jq is missing | Federico asked for guards against secret and PII leakage |
| 2026-12-05 | F0.1 | TypeScript pinned to 6.0.x instead of latest (7.0.2); Node upgraded to current LTS | typescript-eslint requires TypeScript < 6.1; react-router 8 requires Node >= 22.22 |
| 2026-12-05 | Section 4, F1.1 | `PitchClass` is any letter with up to two sharps or flats, not just the 17 everyday names | Correct spelling needs E#, Fb, B#, Cb and F## (G# harmonic minor) |
| 2026-12-05 | Section 4, F1.4 | `ChordQuality` gains `m7b5` | The diatonic 7th chords need it (vii in major, ii in minor) |
| 2026-12-05 | Section 11, CLAUDE.md, both skills | Added the `humanizer` skill; Claude runs it on every report, doc, plan text, commit message and lesson it writes for Federico | Federico asked for it |
| 2026-12-05 | F0.3, all mentions of the ship command | The ship command is `/ship-commit`, not `/ship` | Claude Code has another `ship` skill that opens pull requests, which breaks the main-only rule |
| 2026-12-06 | Sections 2, 7, 14; F2; F15.1, F15.2 | Light "Goldtop" theme (aged cream, black, dark gold, rosewood neck) replaces the dark purple theme; new token set and degree colors; Libre Caslon Text + Instrument Sans self-hosted via Fontsource; dark mode moved to v2; F15 boxes say theme colors instead of dark | Federico found the dark UI generic and picked Goldtop from three directions based on his guitars |
| 2026-12-06 | Section 10, F3.4 | New `perf` Vitest project for `*.perf.browser.test.tsx`: same Chromium setup as `component`, run by `test:perf` inside `check`, outside the coverage run. The 16.7 ms budget is unchanged | V8 coverage slows all JavaScript about 4x: the F3.4 perf test measured an 18.4 ms median under coverage and 4.2 ms without, so `check` failed at random |
| 2026-12-06 | Section 7, F3.5 | Added F3.5: a vertical fretboard view with a toggle button in portrait | Federico checked the playground on his phone: 0 to 5 looks great, 0 to 12 works but needs panning |
| 2026-12-06 | F4.4 | Added F4.4: crunch and high gain voices on the clean samples, auditioned next to the GM distorted soundfonts | Federico wants a rock and metal sound as well as the clean one |
| 2026-12-06 | Section 4, F5.3 | `Settings` gains `guitarSound`; F5.3 gains a guitar sound picker | Federico wants people to pick the sound they like in the app |
| 2026-12-06 | Section 4, F5.3 | `guitarSound` is `clean`, `overdrive` or `highGain` (crunch dropped); F5.3 gains a task to self-host the FluidR3 overdrive soundfont and raise its level | Federico picked these three after listening; overdrive sounded a bit quiet |
| 2026-12-07 | F10.2, F11.2 | F10.2 is wired into the lesson player only; F11.2 gains a box to send practice XP through `awardXp` | The Practice tab is a placeholder until F11 |
| 2026-12-07 | C2, section 9 (Unit 2) | The 2.5 checkpoint ships untimed; the "timed bonus" is deferred | The app has no timer screen and no rule for the time limit or the bonus XP, so it needs its own design |
| 2026-12-08 | C3, section 9 (Unit 3) | Lesson 3.5 has 6 places for C up to fret 12 instead of 5 | Standard tuning has one C on each string from the nut to fret 12 |
| 2026-12-07 | C4, F6.2 | `nameInterval` names the root as `buildInterval` does (G# up to A, not Ab up to A), and its test checks the spelling rule instead of the neck's default name | The theory review of unit 4 found prompts whose right answer was wrong on paper |
| 2026-12-08 | F15.3 | "Mutation workflow green; all suites green on `main`" is now two boxes: all suites green on `main`, and a **You:** box for the mutation workflow, checked after shipping | The workflow only tests pushed code, and `/ship-commit` won't push while a box is open |
| 2026-12-09 | Section 7, F16 | Added F16 Frontend refresh: direction A (Songbook) from the UI audit, plus the wood lesson header with an edge-to-edge board on phones and round note chips; section 7 gains motion tokens, a second shape (round) for note chips, wood behind the lesson header, and a desktop rail | Federico picked direction A plus those two pieces of B from the audit mockups |
| 2026-12-09 | Section 8, C7 | Lesson boards no longer take a hand-typed `degree` on a marker. A board with `root` works out the degrees from src/theory, and the section 8 example uses `root="G"` | The audit found lesson degrees typed by hand, which src/theory should decide |

---

## Appendix: sources

- Sample licenses: [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) (code MIT, samples CC BY 3.0, electric guitar from Karoryfer), [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) (FluidR3 CC BY 3.0, MusyngKite CC BY-SA 3.0), [smplr](https://www.npmjs.com/package/smplr).
- Claude Code: [best practices](https://code.claude.com/docs/en/best-practices), [skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents), [hooks](https://code.claude.com/docs/en/hooks), [hooks guide](https://code.claude.com/docs/en/hooks-guide), [skill authoring](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices), [code review](https://code.claude.com/docs/en/code-review).
- Workflow: [red/green TDD with agents](https://simonwillison.net/guides/agentic-engineering-patterns/red-green-tdd/), [committing straight to trunk](https://trunkbaseddevelopment.com/committing-straight-to-the-trunk/), [Lefthook with agents](https://stevekinney.com/courses/self-testing-ai-agents/git-hooks-with-lefthook).
- Testing: [Vitest Browser Mode](https://vitest.dev/guide/browser/why), [fast-check with Vitest](https://fast-check.dev/docs/tutorials/setting-up-your-test-environment/property-based-testing-with-vitest/), [Playwright service workers](https://playwright.dev/docs/service-workers), [Playwright snapshots](https://playwright.dev/docs/test-snapshots), [Playwright accessibility](https://playwright.dev/docs/accessibility-testing), [Stryker vitest runner](https://stryker-mutator.io/docs/stryker-js/vitest-runner/), [Vite static deploy](https://vite.dev/guide/static-deploy), [Lighthouse CI](https://unlighthouse.dev/learn-lighthouse/lighthouse-ci), [testing the PWA SW](https://vite-pwa-org.netlify.app/guide/testing-service-worker).
- npm versions checked Dec 5, 2026: tonal 6.19.1, vite 8.4.1, react 19.3.1, vite-plugin-pwa 2.0.0, zustand 5.1.0, @mdx-js/rollup 3.1.1, zod 4.6.7, vitest 5.1.2, tailwindcss 4.3.5, react-router 8.5.3, tone 15.1.22, smplr 1.3.0.
