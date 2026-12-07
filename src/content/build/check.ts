// `npm run content:check` (docs/PLAN.md sections 8 and 10, F8.3). Pure: it takes the files' text
// and returns what is wrong, so scripts/content-check.ts only reads the folder and prints.
import { evaluate } from '@mdx-js/mdx';
import { Fragment, isValidElement, type ReactNode } from 'react';
import * as runtime from 'react/jsx-runtime';
import remarkFrontmatter from 'remark-frontmatter';
import { z } from 'zod';
import { buildQuestions, createRng, resolveParams } from '../../engine';
import { TUNINGS, TUNING_IDS, type TuningId } from '../../theory';
import { placeDiagram } from '../diagrams/positions';
import { DIAGRAM_SCHEMAS, VISUAL_COMPONENTS } from '../diagrams/schemas';
import { lessonSchema, unitSchema, type LessonFrontmatter, type UnitMeta } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

export type ContentFile = { path: string; text: string };
export type ContentRule =
  'schema' | 'generator' | 'unique-id' | 'order' | 'visual' | 'words' | 'checkpoint';
export type ContentProblem = { file: string; rule: ContentRule; message: string };

/** Section 8: no card over 50 words. */
export const MAX_CARD_WORDS = 50;
/** Seeds each generated quiz is built with, in each tuning, to catch params with no question. */
const SEEDS = 10;

const UNIT_FILE = /^content\/units\/([^/]+)\/unit\.yaml$/;
const UNIT_LESSON = /^content\/units\/([^/]+)\/[^/]+\.mdx$/;
const FIXTURE = /^content\/fixtures\/[^/]+\.mdx$/;

type Lesson = { file: string; folder?: string; data?: LessonFrontmatter };
type Unit = { file: string; folder: string; data?: UnitMeta };

/** Stand-ins for the lesson components: they draw nothing, they let the check see the tree. */
const NAMES = ['Card', ...Object.keys(DIAGRAM_SCHEMAS)];
const STUBS = Object.fromEntries(
  NAMES.map((name) => {
    const Stub = () => null;
    Object.defineProperty(Stub, 'name', { value: name });
    return [name, Stub];
  }),
);
const nameOf = (type: unknown): string | undefined => NAMES.find((n) => STUBS[n] === type);

const cardSchema = z.object({ title: z.string().trim().min(1) });
const countWords = (text: string) =>
  text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const childrenOf = (node: ReactNode): ReactNode =>
  isValidElement<{ children?: ReactNode }>(node) ? node.props.children : undefined;
const list = (node: ReactNode): ReactNode[] => (Array.isArray(node) ? node.flat(Infinity) : [node]);

/** What a card holds: its words (props other than children don't count) and its diagrams. */
function walk(
  node: ReactNode,
  found: { words: number; diagrams: { name: string; props: object }[] },
) {
  for (const n of list(node)) {
    if (typeof n === 'string' || typeof n === 'number') found.words += countWords(String(n));
    else if (isValidElement<object>(n)) {
      const name = nameOf(n.type);
      if (name) found.diagrams.push({ name, props: n.props });
      walk(childrenOf(n), found);
    }
  }
  return found;
}

async function checkBody(
  source: string,
  tunings: readonly TuningId[],
  report: (r: ContentRule, m: string) => void,
) {
  let tree: ReactNode;
  try {
    const { default: Content } = await evaluate(source, {
      ...runtime,
      remarkPlugins: [remarkFrontmatter],
    });
    tree = Content({ components: STUBS });
  } catch (e) {
    report('schema', `the body doesn't compile: ${(e as Error).message}`);
    return;
  }
  const top =
    isValidElement<{ children?: ReactNode }>(tree) && tree.type === Fragment
      ? list(tree.props.children)
      : list(tree);
  let cards = 0;
  for (const node of top) {
    if (node === null || node === undefined || typeof node === 'boolean') continue;
    if (typeof node === 'string' && node.trim() === '') continue;
    if (!isValidElement<object>(node) || node.type !== STUBS.Card) {
      report('schema', 'content outside a <Card> never shows: put it in a card');
      continue;
    }
    cards++;
    const title = cardSchema.safeParse(node.props);
    const name = title.success ? `"${title.data.title}"` : `card ${cards}`;
    if (!title.success) report('schema', `${name} needs a title`);
    const { words, diagrams } = walk(childrenOf(node), { words: 0, diagrams: [] });
    for (const d of diagrams) {
      const schema = DIAGRAM_SCHEMAS[d.name as keyof typeof DIAGRAM_SCHEMAS];
      const result = schema.safeParse(d.props);
      if (!result.success) {
        report(
          'schema',
          `${name}: <${d.name}> ${z.prettifyError(result.error).replaceAll('\n', ' ')}`,
        );
        continue;
      }
      // Valid props can still have no place on the neck in some tuning; production draws nothing.
      // A fretboard with a tuning toggle draws in the toggle's tunings, whatever the lesson's.
      const toggled =
        d.name === 'Fretboard' ? (result.data as { tunings?: TuningId[] }).tunings : undefined;
      for (const id of toggled ?? tunings) {
        try {
          placeDiagram(d.name, result.data, TUNINGS[id]);
        } catch (e) {
          report(
            'visual',
            `${name}: <${d.name}> can't be drawn in ${TUNINGS[id].name}: ${(e as Error).message}`,
          );
        }
      }
    }
    if (!diagrams.some((d) => (VISUAL_COMPONENTS as readonly string[]).includes(d.name))) {
      report('visual', `${name} has no visual: add a diagram (${VISUAL_COMPONENTS.join(', ')})`);
    }
    if (words > MAX_CARD_WORDS) {
      report('words', `${name} has ${words} words; a card holds at most ${MAX_CARD_WORDS}`);
    }
  }
  if (cards === 0) report('schema', 'the body has no cards');
}

/** Lessons follow the tuning in the settings unless they pin one, so every tuning must work. */
const tuningsFor = (data?: LessonFrontmatter): readonly TuningId[] =>
  data?.tuning ? [data.tuning] : TUNING_IDS;

function checkQuiz(data: LessonFrontmatter, report: (r: ContentRule, m: string) => void) {
  let paramsOk = true;
  data.quiz.forEach((spec, i) => {
    if (spec.type !== 'generated') return;
    try {
      resolveParams(spec.generator, spec.params, 1);
    } catch (e) {
      paramsOk = false;
      const why = e instanceof z.ZodError ? z.prettifyError(e).replaceAll('\n', ' ') : String(e);
      report('generator', `quiz ${i + 1} (${spec.generator}): ${why}`);
    }
  });
  if (!paramsOk) return;
  for (const id of tuningsFor(data)) {
    try {
      for (let seed = 0; seed < SEEDS; seed++)
        buildQuestions(data.quiz, TUNINGS[id], createRng(seed));
    } catch (e) {
      report(
        'generator',
        `the quiz can't be built in ${TUNINGS[id].name}: ${(e as Error).message}`,
      );
    }
  }
}

function contiguous(orders: number[]): boolean {
  return [...orders].sort((a, b) => a - b).every((o, i) => o === i + 1);
}

export async function checkContent(files: readonly ContentFile[]): Promise<ContentProblem[]> {
  const problems: ContentProblem[] = [];
  const reporter = (file: string) => (rule: ContentRule, message: string) =>
    problems.push({ file, rule, message });

  const units: Unit[] = [];
  const lessons: Lesson[] = [];
  for (const { path, text } of files) {
    const report = reporter(path);
    const unitMatch = UNIT_FILE.exec(path);
    if (unitMatch) {
      const unit: Unit = { file: path, folder: unitMatch[1]! };
      try {
        const result = unitSchema.safeParse(parseYaml(text, path));
        if (result.success) unit.data = result.data;
        else report('schema', z.prettifyError(result.error).replaceAll('\n', ' '));
      } catch (e) {
        report('schema', (e as Error).message);
      }
      units.push(unit);
      continue;
    }
    const lessonMatch = UNIT_LESSON.exec(path);
    if (!lessonMatch && !FIXTURE.test(path)) continue;
    const lesson: Lesson = { file: path, folder: lessonMatch?.[1] };
    try {
      const result = lessonSchema.safeParse(splitFrontmatter(text, path).data);
      if (result.success) lesson.data = result.data;
      else report('schema', z.prettifyError(result.error).replaceAll('\n', ' '));
    } catch (e) {
      report('schema', (e as Error).message);
    }
    if (lesson.data) checkQuiz(lesson.data, report);
    await checkBody(text, tuningsFor(lesson.data), report);
    lessons.push(lesson);
  }

  // Unique ids: lessons (fixtures too, they share the registry) and units.
  const seen = new Map<string, string>();
  for (const l of lessons) {
    if (!l.data) continue;
    const first = seen.get(l.data.id);
    if (first) reporter(l.file)('unique-id', `lesson id ${l.data.id} is taken by ${first}`);
    else seen.set(l.data.id, l.file);
  }
  const unitIds = new Map<string, string>();
  for (const u of units) {
    if (!u.data) continue;
    const first = unitIds.get(u.data.id);
    if (first) reporter(u.file)('unique-id', `unit id ${u.data.id} is taken by ${first}`);
    else unitIds.set(u.data.id, u.file);
  }

  // Every unit folder with lessons has a unit.yaml, and its lessons say they belong to it.
  const folders = new Set(lessons.flatMap((l) => (l.folder ? [l.folder] : [])));
  for (const folder of folders) {
    if (!units.some((u) => u.folder === folder)) {
      reporter(`content/units/${folder}`)('schema', 'the folder has lessons but no unit.yaml');
    }
  }

  const valid = units.filter((u): u is Required<Unit> => u.data !== undefined);
  const unitOrders = valid.map((u) => u.data.order);
  if (!contiguous(unitOrders)) {
    reporter('content/units')(
      'order',
      `units must be numbered 1, 2, 3... with no gaps; found ${[...unitOrders].sort((a, b) => a - b).join(', ')}`,
    );
  }
  for (const unit of valid) {
    const own = lessons.filter((l) => l.folder === unit.folder && l.data);
    for (const l of own) {
      if (l.data!.unit !== unit.data.id) {
        reporter(l.file)(
          'schema',
          `unit is ${l.data!.unit}, but the folder is unit ${unit.data.id}`,
        );
      }
    }
    // A lesson whose frontmatter didn't parse has no order: its schema problem is the one to fix.
    if (lessons.some((l) => l.folder === unit.folder && !l.data)) continue;
    const orders = own.map((l) => l.data!.order);
    if (!contiguous(orders)) {
      reporter(unit.file)(
        'order',
        `lessons in ${unit.data.id} must be numbered 1, 2, 3... with no gaps or repeats; found ${[...orders].sort((a, b) => a - b).join(', ')}`,
      );
    }
    const checkpoint = own.find((l) => l.data!.id === unit.data.checkpointLessonId);
    if (!checkpoint) {
      reporter(unit.file)(
        'checkpoint',
        `checkpointLessonId ${unit.data.checkpointLessonId} is not a lesson in this unit`,
      );
    } else if (checkpoint.data!.order !== Math.max(...orders)) {
      reporter(unit.file)(
        'checkpoint',
        `the checkpoint ${checkpoint.data!.id} must be the unit's last lesson`,
      );
    }
  }

  return problems.sort((a, b) => a.file.localeCompare(b.file));
}
