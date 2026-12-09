import { create } from 'zustand';
import type { BoardOrientation } from '../fretboard';

/**
 * The board view the player picked with "Vertical view" (F3.5). It lives above the questions, so
 * it holds through Check and on to the next question, for as long as the app is open.
 */
export const useBoardView = create<{
  view: BoardOrientation;
  setView: (view: BoardOrientation) => void;
}>((set) => ({
  view: 'horizontal',
  setView: (view) => set({ view }),
}));
