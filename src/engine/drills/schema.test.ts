import { describe, expect, it } from 'vitest';
import { DRILLS } from './config';
import { checkDrills, parseDrills } from './schema';

type Json = Record<string, unknown>;

/** A copy of the real config to break one thing in. */
const copy = (): Json[] => structuredClone(DRILLS) as unknown as Json[];
const levelsOf = (drill: Json) => drill.levels as Json[];
const generatorsOf = (level: Json) => level.generators as Json[];

describe('checkDrills', () => {
  it('accepts the config', () => {
    expect(checkDrills(DRILLS)).toEqual([]);
    expect(parseDrills(DRILLS)).toEqual(DRILLS);
  });

  it('rejects something that is not a list of drills', () => {
    expect(checkDrills({})).not.toEqual([]);
    expect(checkDrills([])).not.toEqual([]);
  });

  it('rejects two drills with the same id', () => {
    const config = copy();
    config[1]!.id = config[0]!.id;
    expect(checkDrills(config).join('\n')).toMatch(/same id/);
  });

  it('rejects a bad drill id', () => {
    const config = copy();
    config[0]!.id = 'Find Note';
    expect(checkDrills(config)).not.toEqual([]);
  });

  it('rejects an unknown field', () => {
    const config = copy();
    config[0]!.colour = 'red';
    expect(checkDrills(config)).not.toEqual([]);
  });

  it('rejects a drill without all five levels in order', () => {
    const missing = copy();
    levelsOf(missing[0]!).pop();
    expect(checkDrills(missing).join('\n')).toMatch(/levels 1 to 5/);

    const swapped = copy();
    const levels = levelsOf(swapped[0]!);
    [levels[0], levels[1]] = [levels[1]!, levels[0]!];
    expect(checkDrills(swapped).join('\n')).toMatch(/levels 1 to 5/);
  });

  it.each(['2', '2.', '0.1', '13.1', '2.0', 'u2-l1', ' 2.1'])(
    'rejects %j as a lesson number',
    (number) => {
      const config = copy();
      levelsOf(config[0]!)[0]!.unlockedBy = number;
      expect(checkDrills(config)).not.toEqual([]);
    },
  );

  it('accepts units up to 12 and lessons past 9', () => {
    const config = copy();
    const levels = levelsOf(config[5]!);
    levels[4]!.unlockedBy = '12.10';
    expect(checkDrills(config)).toEqual([]);
  });

  it('rejects a level that unlocks before the level under it', () => {
    const config = copy();
    const levels = levelsOf(config[0]!);
    levels[1]!.unlockedBy = '1.1';
    expect(checkDrills(config).join('\n')).toMatch(/before level 1/);
  });

  it('rejects a level with no generators', () => {
    const config = copy();
    levelsOf(config[0]!)[0]!.generators = [];
    expect(checkDrills(config)).not.toEqual([]);
  });

  it('rejects an unknown generator', () => {
    const config = copy();
    generatorsOf(levelsOf(config[0]!)[0]!)[0]!.generator = 'guessSong';
    expect(checkDrills(config)).not.toEqual([]);
  });

  it("rejects params the generator's own schema refuses at that level", () => {
    const config = copy();
    generatorsOf(levelsOf(config[0]!)[2]!)[0]!.params = { frets: [12, 0] };
    const problems = checkDrills(config);
    expect(problems.join('\n')).toMatch(/findNote.*level 3/);

    const unknownParam = copy();
    generatorsOf(levelsOf(unknownParam[0]!)[0]!)[0]!.params = { colour: 'red' };
    expect(checkDrills(unknownParam)).not.toEqual([]);
  });

  it('rejects an unknown tuning', () => {
    const config = copy();
    levelsOf(config[5]!)[3]!.tuning = 'openG';
    expect(checkDrills(config)).not.toEqual([]);
  });

  it('rejects an empty title, summary or label', () => {
    for (const breakIt of [
      (c: Json[]) => (c[0]!.title = ' '),
      (c: Json[]) => (c[0]!.summary = ''),
      (c: Json[]) => (levelsOf(c[0]!)[0]!.label = ''),
    ]) {
      const config = copy();
      breakIt(config);
      expect(checkDrills(config)).not.toEqual([]);
    }
  });

  it('says where each problem is', () => {
    const config = copy();
    levelsOf(config[2]!)[1]!.unlockedBy = 'soon';
    const [problem] = checkDrills(config);
    expect(problem).toMatch(/^2\.levels\.1\.unlockedBy: /);
  });

  it('parseDrills throws with every problem listed', () => {
    const config = copy();
    config[0]!.title = '';
    levelsOf(config[1]!)[0]!.unlockedBy = 'soon';
    expect(() => parseDrills(config)).toThrow(/0\.title[\s\S]*1\.levels\.0\.unlockedBy/);
  });
});
