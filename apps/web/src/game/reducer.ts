import type { Board, FinalClue } from '../api';
import type { ClueResult } from './types';

export type Phase =
  | 'loading' // fetching the board for `round`
  | 'error'
  | 'board'
  | 'wager' // Daily Double wager before the clue is shown
  | 'clue'
  | 'loadingFinal'
  | 'finalWager'
  | 'finalClue'
  | 'summary';

export type Round = 1 | 2;

export interface GameState {
  phase: Phase;
  round: Round;
  board: Board | null;
  final: FinalClue | null;
  score: number;
  /** Clue currently open. While it stays open after answering, the stored
   * result (in `results`) is what flips the modal into feedback mode. */
  activeClueId: number | null;
  /** Amount at stake for the open Daily Double or Final Jeopardy! clue. */
  wager: number | null;
  /** Results for the current board, keyed by clue id (drives cell disabling). */
  results: Record<number, ClueResult>;
  /** Every result of the game in play order, for the summary review. */
  review: ClueResult[];
  /** Final Jeopardy! was skipped because the score was $0 or less. */
  skippedFinal: boolean;
  error: string | null;
}

export const initialState: GameState = {
  phase: 'loading',
  round: 1,
  board: null,
  final: null,
  score: 0,
  activeClueId: null,
  wager: null,
  results: {},
  review: [],
  skippedFinal: false,
  error: null,
};

export type GameAction =
  | { type: 'boardLoaded'; board: Board }
  | { type: 'loadFailed'; message: string }
  | { type: 'clueSelected'; clueId: number }
  | { type: 'wagerPlaced'; amount: number }
  | { type: 'clueResolved'; result: ClueResult }
  | { type: 'answerOverridden'; clueId: number }
  | { type: 'clueClosed' }
  | { type: 'roundEnded' }
  | { type: 'finalLoaded'; final: FinalClue }
  | { type: 'finalWagerPlaced'; amount: number }
  | { type: 'finalResolved'; result: ClueResult }
  | { type: 'finalClosed' }
  | { type: 'restarted' };

export function totalClues(board: Board): number {
  return board.categories.reduce((n, category) => n + category.clues.length, 0);
}

/** Board value of the most expensive clue in the round (true-daily-double floor). */
export function roundMaximum(round: Round): number {
  return round === 1 ? 1000 : 2000;
}

export function dailyDoubleMaxWager(score: number, round: Round): number {
  return Math.max(score, roundMaximum(round));
}

export function finalMaxWager(score: number): number {
  return Math.max(score, 0);
}

function findClue(state: GameState, clueId: number) {
  return state.board?.categories.flatMap((c) => c.clues).find((clue) => clue.id === clueId);
}

function advanceRound(state: GameState): GameState {
  if (state.round === 1) {
    return { ...state, phase: 'loading', round: 2, board: null, results: {}, activeClueId: null };
  }
  if (state.score <= 0) {
    // The show's rule: you need a positive score to play Final Jeopardy!
    return { ...state, phase: 'summary', skippedFinal: true };
  }
  return { ...state, phase: 'loadingFinal' };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'boardLoaded':
      return { ...state, phase: 'board', board: action.board, results: {}, error: null };

    case 'loadFailed':
      return { ...state, phase: 'error', error: action.message };

    case 'clueSelected': {
      if (state.phase !== 'board' || state.results[action.clueId]) return state;
      const clue = findClue(state, action.clueId);
      if (!clue) return state;
      return {
        ...state,
        phase: clue.daily_double ? 'wager' : 'clue',
        activeClueId: action.clueId,
        wager: null,
      };
    }

    case 'wagerPlaced': {
      if (state.phase !== 'wager') return state;
      const max = dailyDoubleMaxWager(state.score, state.round);
      return { ...state, phase: 'clue', wager: Math.max(5, Math.min(action.amount, max)) };
    }

    case 'clueResolved':
      if (state.phase !== 'clue' || state.activeClueId !== action.result.clue.id) return state;
      return {
        ...state,
        score: state.score + action.result.delta,
        results: { ...state.results, [action.result.clue.id]: action.result },
        review: [...state.review, action.result],
      };

    /**
     * "Close enough" — the player overrules a wrong judgment.
     *
     * Answer matching is fuzzy and sometimes wrong (a nickname, an alternate
     * spelling, a transliteration the variant list misses), so the person who
     * knows what they meant gets the last word. Scoring reverses the loss and
     * awards the stake instead, which is a swing of twice the stake.
     */
    case 'answerOverridden': {
      if (state.phase !== 'clue' && state.phase !== 'finalClue') return state;
      const onScreen =
        state.phase === 'clue'
          ? state.activeClueId === action.clueId
          : state.final?.id === action.clueId;
      if (!onScreen) return state;

      const result = state.results[action.clueId];
      // Only a judged wrong answer can be overruled: a pass had nothing to
      // judge, and a correct one has nothing to fix. Re-clicking is a no-op
      // for the same reason, so the score cannot be pumped.
      if (!result || result.correct || result.guess === null) return state;

      const overruled: ClueResult = {
        ...result,
        correct: true,
        delta: result.stake,
        overridden: true,
      };
      return {
        ...state,
        score: state.score - result.delta + overruled.delta,
        results: { ...state.results, [action.clueId]: overruled },
        review: state.review.map((entry) => (entry.clue.id === action.clueId ? overruled : entry)),
      };
    }

    case 'clueClosed': {
      if (state.phase !== 'clue') return state;
      const finished =
        state.board !== null && Object.keys(state.results).length >= totalClues(state.board);
      const back: GameState = { ...state, activeClueId: null, wager: null, phase: 'board' };
      return finished ? advanceRound(back) : back;
    }

    case 'roundEnded':
      return state.phase === 'board' ? advanceRound(state) : state;

    case 'finalLoaded':
      return state.phase === 'loadingFinal'
        ? { ...state, phase: 'finalWager', final: action.final }
        : state;

    case 'finalWagerPlaced': {
      if (state.phase !== 'finalWager') return state;
      const amount = Math.max(0, Math.min(action.amount, finalMaxWager(state.score)));
      return { ...state, phase: 'finalClue', wager: amount };
    }

    case 'finalResolved':
      if (state.phase !== 'finalClue' || state.final?.id !== action.result.clue.id) return state;
      return {
        ...state,
        score: state.score + action.result.delta,
        results: { ...state.results, [action.result.clue.id]: action.result },
        review: [...state.review, action.result],
      };

    case 'finalClosed':
      return state.phase === 'finalClue' ? { ...state, phase: 'summary' } : state;

    case 'restarted':
      return initialState;
  }
}
