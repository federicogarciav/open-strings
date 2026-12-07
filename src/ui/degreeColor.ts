// Degree colors (docs/PLAN.md section 7), shared by the fretboard, chips and lesson diagrams.

export type DegreeRole = 'root' | 'third' | 'fifth' | 'seventh' | 'blue' | 'other';

const ROLES: Record<string, DegreeRole> = {
  '1': 'root',
  '3': 'third',
  b3: 'third',
  '5': 'fifth',
  '7': 'seventh',
  b7: 'seventh',
  b5: 'blue',
};

/** Which color family a degree label (as `degreeLabel` in src/theory spells it) belongs to. */
export function degreeRole(degree: string | number): DegreeRole {
  return ROLES[String(degree).trim()] ?? 'other';
}

/** The CSS color for a degree, as a token reference: `var(--degree-root)` and so on. */
export function degreeColor(degree: string | number): string {
  return `var(--degree-${degreeRole(degree)})`;
}

// Section 7: dark fills take ivory labels, light fills take ink.
const DARK_FILLS: ReadonlySet<DegreeRole> = new Set(['root', 'fifth', 'seventh']);

/** Whether a label drawn on this degree's fill takes ink (light fills) rather than ivory. */
export function degreeLabelIsInk(degree: string | number): boolean {
  return !DARK_FILLS.has(degreeRole(degree));
}

/** The text color for a label drawn on a degree marker or swatch. */
export function degreeLabelColor(degree: string | number): string {
  return degreeLabelIsInk(degree) ? 'var(--text)' : 'var(--on-primary)';
}
