import { describe, expect, it } from 'vitest';
import type { Board, Clue, FinalClue } from '../api';
import {
  dailyDoubleMaxWager,
  finalMaxWager,
  gameReducer,
  initialState,
  totalClues,
  type GameState,
} from './reducer';
import type { ClueResult } from './types';

function makeClue(id: number, value: number, dailyDouble = false): Clue {
  return {
    id,
    round: 1,
    value,
    category: 'HISTORY',
    comments: null,
    clue_text: `clue ${id}`,
    air_date: null,
    daily_double: dailyDouble,
  };
}

const board: Board = {
  round: 1,
  categories: [
    { category: 'HISTORY', clues: [makeClue(1, 200), makeClue(2, 400, true)] },
    { category: 'SCIENCE', clues: [makeClue(3, 200)] },
  ],
};

const finalClue: FinalClue = {
  id: 99,
  category: 'WORLD RIVERS',
  comments: null,
  clue_text: 'final clue',
};

function makeResult(clue: Clue, overrides: Partial<ClueResult> = {}): ClueResult {
  return {
    clue,
    category: 'HISTORY',
    guess: 'something',
    correct: true,
    similarity: 100,
    correctResponse: 'the answer',
    stake: clue.value ?? 0,
    delta: clue.value ?? 0,
    ...overrides,
  };
}

function loaded(): GameState {
  return gameReducer(initialState, { type: 'boardLoaded', board });
}

function play(state: GameState, clue: Clue, overrides: Partial<ClueResult> = {}): GameState {
  state = gameReducer(state, { type: 'clueSelected', clueId: clue.id });
  if (state.phase === 'wager') {
    state = gameReducer(state, { type: 'wagerPlaced', amount: overrides.stake ?? 500 });
  }
  state = gameReducer(state, { type: 'clueResolved', result: makeResult(clue, overrides) });
  return gameReducer(state, { type: 'clueClosed' });
}

describe('gameReducer basics', () => {
  it('loads the board and scores plain clues', () => {
    let state = play(loaded(), makeClue(1, 200));
    expect(state.score).toBe(200);
    expect(state.phase).toBe('board');
    state = play(state, makeClue(3, 200), { correct: false, delta: -200 });
    expect(state.score).toBe(0);
    expect(state.review).toHaveLength(2);
  });

  it('records load failures', () => {
    const state = gameReducer(initialState, { type: 'loadFailed', message: 'down' });
    expect(state.phase).toBe('error');
  });

  it('ignores selecting an already-played clue', () => {
    const state = play(loaded(), makeClue(1, 200));
    expect(gameReducer(state, { type: 'clueSelected', clueId: 1 })).toBe(state);
  });

  it('restart returns to the initial state', () => {
    const state = gameReducer(play(loaded(), makeClue(1, 200)), { type: 'restarted' });
    expect(state).toEqual(initialState);
  });

  it('counts total clues', () => {
    expect(totalClues(board)).toBe(3);
  });
});

describe('daily doubles', () => {
  it('routes a daily double through the wager phase', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 2 });
    expect(state.phase).toBe('wager');
    state = gameReducer(state, { type: 'wagerPlaced', amount: 800 });
    expect(state.phase).toBe('clue');
    expect(state.wager).toBe(800);
  });

  it('clamps the wager between $5 and the true-daily-double max', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 2 });
    state = gameReducer(state, { type: 'wagerPlaced', amount: 99999 });
    expect(state.wager).toBe(dailyDoubleMaxWager(0, 1)); // $1,000 floor at $0 score
    state = gameReducer(loaded(), { type: 'clueSelected', clueId: 2 });
    state = gameReducer(state, { type: 'wagerPlaced', amount: -50 });
    expect(state.wager).toBe(5);
  });

  it('a wrong daily double answer costs the wager', () => {
    const state = play(loaded(), makeClue(2, 400, true), {
      correct: false,
      stake: 700,
      delta: -700,
    });
    expect(state.score).toBe(-700);
  });
});

describe('round progression and final', () => {
  it('advances to round 2 when round 1 ends', () => {
    const state = gameReducer(loaded(), { type: 'roundEnded' });
    expect(state.phase).toBe('loading');
    expect(state.round).toBe(2);
  });

  it('auto-advances when the last clue closes', () => {
    let state = loaded();
    state = play(state, makeClue(1, 200));
    state = play(state, makeClue(2, 400, true), { stake: 500, delta: 500 });
    state = play(state, makeClue(3, 200));
    expect(state.phase).toBe('loading');
    expect(state.round).toBe(2);
  });

  it('goes to final wager after round 2 with a positive score', () => {
    let state: GameState = { ...loaded(), round: 2, score: 1000 };
    state = gameReducer(state, { type: 'roundEnded' });
    expect(state.phase).toBe('loadingFinal');
    state = gameReducer(state, { type: 'finalLoaded', final: finalClue });
    expect(state.phase).toBe('finalWager');
  });

  it('skips final with a non-positive score', () => {
    let state: GameState = { ...loaded(), round: 2, score: -200 };
    state = gameReducer(state, { type: 'roundEnded' });
    expect(state.phase).toBe('summary');
    expect(state.skippedFinal).toBe(true);
  });

  it('clamps the final wager to the score', () => {
    let state: GameState = {
      ...loaded(),
      phase: 'finalWager',
      score: 600,
      final: finalClue,
    };
    state = gameReducer(state, { type: 'finalWagerPlaced', amount: 5000 });
    expect(state.wager).toBe(finalMaxWager(600));
    expect(state.phase).toBe('finalClue');
  });

  it('resolves final and ends in the summary', () => {
    let state: GameState = {
      ...loaded(),
      phase: 'finalClue',
      score: 600,
      final: finalClue,
      wager: 600,
    };
    const clue = { ...makeClue(99, 0), round: 3, value: null };
    state = gameReducer(state, {
      type: 'finalResolved',
      result: makeResult(clue, { stake: 600, delta: 600 }),
    });
    expect(state.score).toBe(1200);
    state = gameReducer(state, { type: 'finalClosed' });
    expect(state.phase).toBe('summary');
  });
});
