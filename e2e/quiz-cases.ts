// The playground URL for one question of each type (docs/PLAN.md F6.5), shared by the e2e,
// a11y and visual specs.
const MULTIPLE_CHOICE = {
  prompt: 'How many letters are in the musical alphabet?',
  options: ['7', '12', '5'],
  answer: 0,
};
export const TYPE_URLS: Record<string, string> = {
  findNote: 'gen=findNote',
  nameNote: 'gen=nameNote',
  buildInterval: 'gen=buildInterval',
  nameInterval: 'gen=nameInterval',
  completeScale: 'gen=completeScale',
  spellScale: 'gen=spellScale',
  spellChord: 'gen=spellChord',
  keyQuestion: 'gen=keyQuestion',
  placeShape: 'gen=placeShape',
  multipleChoice: `gen=multipleChoice&params=${encodeURIComponent(JSON.stringify(MULTIPLE_CHOICE))}`,
};

/** Matches text that starts with `text`, read literally. */
export const startingWith = (text: string): RegExp =>
  new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
