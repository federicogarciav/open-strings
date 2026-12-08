import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng } from '../engine';
import { TUNINGS } from '../theory';
import { splitFrontmatter } from './build/frontmatter';
import { lessonSchema } from './schema';

// docs/PLAN.md C3: lesson 3.5 is about every C on the neck, so its quiz must always ask for them.

const lesson = lessonSchema.parse(
  splitFrontmatter(readFileSync('content/units/03-whole-neck/05-one-note.mdx', 'utf8')).data,
);

describe('lesson 3.5, one note everywhere', () => {
  it('opens by asking for every C, and never asks for it again', () => {
    for (let seed = 0; seed < 50; seed++) {
      const [first, ...rest] = buildQuestions(lesson.quiz, TUNINGS.standard, createRng(seed));
      expect(first!.prompt).toBe('Tap every C on every string, frets 0–12.');
      expect(first!.answer).toHaveLength(6);
      expect(rest.map((q) => q.prompt)).not.toContain(first!.prompt);
    }
  });
});
