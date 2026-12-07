import { describe, expect, it } from 'vitest';
import { degreeColor, degreeLabelColor, degreeLabelIsInk, degreeRole } from './degreeColor';

// docs/PLAN.md section 7, "Degree colors".
describe('degreeColor', () => {
  it.each([
    ['1', 'root'],
    ['b3', 'third'],
    ['3', 'third'],
    ['5', 'fifth'],
    ['b7', 'seventh'],
    ['7', 'seventh'],
    ['b5', 'blue'],
    ['2', 'other'],
    ['b2', 'other'],
    ['4', 'other'],
    ['#4', 'other'],
    ['6', 'other'],
    ['b6', 'other'],
    ['#5', 'other'],
    ['9', 'other'],
    ['bb7', 'other'],
  ] as const)('maps degree %s to the %s color', (degree, role) => {
    expect(degreeRole(degree)).toBe(role);
    expect(degreeColor(degree)).toBe(`var(--degree-${role})`);
  });

  it('accepts a numeric degree', () => {
    expect(degreeColor(1)).toBe('var(--degree-root)');
    expect(degreeColor(3)).toBe('var(--degree-third)');
    expect(degreeColor(5)).toBe('var(--degree-fifth)');
    expect(degreeColor(7)).toBe('var(--degree-seventh)');
    expect(degreeColor(2)).toBe('var(--degree-other)');
  });

  it('ignores surrounding whitespace', () => {
    expect(degreeColor(' b3 ')).toBe('var(--degree-third)');
  });

  it('falls back to the "other" color for an unknown label', () => {
    expect(degreeColor('')).toBe('var(--degree-other)');
    expect(degreeColor('root')).toBe('var(--degree-other)');
  });
});

// Section 7: the color of a label drawn on a degree marker.
describe('degreeLabelColor', () => {
  it.each([
    ['1', 'var(--on-primary)'],
    ['b3', 'var(--text)'],
    ['3', 'var(--text)'],
    ['5', 'var(--on-primary)'],
    ['b7', 'var(--on-primary)'],
    ['7', 'var(--on-primary)'],
    ['b5', 'var(--text)'],
    ['4', 'var(--text)'],
    ['bb7', 'var(--text)'],
  ])('labels degree %s with %s', (degree, color) => {
    expect(degreeLabelColor(degree)).toBe(color);
    expect(degreeLabelIsInk(degree)).toBe(color === 'var(--text)');
  });
});
