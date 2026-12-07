import { describe, expect, it } from 'vitest';
import { contentChunk, parseYaml, splitFrontmatter } from './frontmatter';

describe('splitFrontmatter', () => {
  it('splits the YAML block from the body and parses it', () => {
    const { data, body, bodyLine } = splitFrontmatter('---\nid: a\nxp: 10\n---\n\nHello\n');
    expect(data).toEqual({ id: 'a', xp: 10 });
    expect(body).toBe('\nHello\n');
    expect(bodyLine).toBe(5);
  });

  it('reads Windows line endings', () => {
    expect(splitFrontmatter('---\r\nid: a\r\n---\r\nBody').data).toEqual({ id: 'a' });
  });

  it('throws when there is no frontmatter', () => {
    expect(() => splitFrontmatter('# Just a heading')).toThrow(/frontmatter/);
  });

  it('throws when the block is never closed', () => {
    expect(() => splitFrontmatter('---\nid: a\n')).toThrow(/frontmatter/);
  });

  it('throws on YAML that does not parse', () => {
    expect(() => splitFrontmatter('---\nid: [a\n---\n')).toThrow();
  });

  it('throws when the frontmatter is not a map', () => {
    expect(() => splitFrontmatter('---\n- a\n- b\n---\n')).toThrow(/map/);
  });
});

describe('parseYaml', () => {
  it('parses a unit.yaml map', () => {
    expect(parseYaml('id: u1\norder: 1\n', 'unit.yaml')).toEqual({ id: 'u1', order: 1 });
  });

  it('names the file when the YAML is broken', () => {
    expect(() => parseYaml('id: [u1', 'content/units/01/unit.yaml')).toThrow(/unit\.yaml/);
  });

  it('throws when the file is not a map', () => {
    expect(() => parseYaml('just text', 'unit.yaml')).toThrow(/map/);
  });
});

describe('contentChunk', () => {
  it('puts each unit folder in its own chunk, lessons and their frontmatter together', () => {
    expect(contentChunk('/repo/content/units/01-alphabet/01-seven-letters.mdx')).toBe(
      'content-01-alphabet',
    );
    expect(contentChunk('/repo/content/units/01-alphabet/02-gaps.mdx?meta')).toBe(
      'content-01-alphabet',
    );
    expect(contentChunk('/repo/content/units/02-low/01-low-e.mdx')).toBe('content-02-low');
    expect(contentChunk('/repo/content/fixtures/low-e.mdx')).toBe('content-fixtures');
  });

  it('reads Windows paths', () => {
    expect(contentChunk('C:\\repo\\content\\units\\03-neck\\a.mdx')).toBe('content-03-neck');
  });

  it('leaves the first-load modules and everything else alone', () => {
    expect(contentChunk('/repo/content/units/01-alphabet/01-seven-letters.mdx?summary')).toBeNull();
    expect(contentChunk('/repo/content/units/01-alphabet/unit.yaml')).toBeNull();
    expect(contentChunk('/repo/src/content/registry.ts')).toBeNull();
    expect(contentChunk('/repo/docs/notes.mdx')).toBeNull();
  });
});
