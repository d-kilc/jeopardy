import type { Board } from '../api';
import type { ClueResult } from './types';

export type Phase = 'loading' | 'error' | 'board' | 'clue' | 'summary';

export interface GameState {
  phase: Phase;
  board: Board | null;
  score: number;
  /** Clue currently open. While it stays open after answering, the stored
   * result (in `results`) is what flips the modal into feedback mode. */
  activeClueId: number | null;
  results: Record<number, ClueResult>;
  error: string | null;
}

export const initialState: GameState = {
  phase: 'loading',
  board: null,
  score: 0,
  activeClueId: null,
  results: {},
  error: null,
};

export type GameAction =
  | { type: 'boardLoaded'; board: Board }
  | { type: 'loadFailed'; message: string }
  | { type: 'clueSelected'; clueId: number }
  | { type: 'clueResolved'; result: ClueResult }
  | { type: 'clueClosed' }
  | { type: 'gameEnded' }
  | { type: 'restarted' };

export function totalClues(board: Board): number {
  return board.categories.reduce((n, category) => n + category.clues.length, 0);
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'boardLoaded':
      return { ...initialState, phase: 'board', board: action.board };

    case 'loadFailed':
      return { ...state, phase: 'error', error: action.message };

    case 'clueSelected':
      if (state.phase !== 'board' || state.results[action.clueId]) return state;
      return { ...state, phase: 'clue', activeClueId: action.clueId };

    case 'clueResolved':
      if (state.phase !== 'clue' || state.activeClueId !== action.result.clue.id) return state;
      return {
        ...state,
        score: state.score + action.result.delta,
        results: { ...state.results, [action.result.clue.id]: action.result },
      };

    case 'clueClosed': {
      if (state.phase !== 'clue') return state;
      const finished =
        state.board !== null && Object.keys(state.results).length >= totalClues(state.board);
      return { ...state, activeClueId: null, phase: finished ? 'summary' : 'board' };
    }

    case 'gameEnded':
      return state.phase === 'board' ? { ...state, phase: 'summary' } : state;

    case 'restarted':
      return initialState;
  }
}
