import { readFileSync } from 'node:fs';
import { splitFrontmatter } from '../src/content/build/frontmatter';
import { lessonSchema, type LessonFrontmatter } from '../src/content/schema';

/** A lesson's frontmatter, read from its MDX file the way the build reads it. */
export function readLessonFile(path: string): LessonFrontmatter {
  return lessonSchema.parse(splitFrontmatter(readFileSync(path, 'utf8')).data);
}
