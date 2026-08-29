import { describe, expect, it } from 'vitest';
import type { Board, Clue } from '../api';
import { gameReducer, initialState, totalClues, type GameState } from './reducer';
import type { ClueResult } from './types';

function makeClue(id: number, value: number): Clue {
  return {
    id,
    round: 1,
    value,
    category: 'HISTORY',
    comments: null,
    clue_text: `clue ${id}`,
    air_date: null,
  };
}

const board: Board = {
  round: 1,
  categories: [
    { category: 'HISTORY', clues: [makeClue(1, 200), makeClue(2, 400)] },
    { category: 'SCIENCE', clues: [makeClue(3, 200)] },
  ],
};

function makeResult(clue: Clue, overrides: Partial<ClueResult> = {}): ClueResult {
  return {
    clue,
    category: 'HISTORY',
    guess: 'something',
    correct: true,
    similarity: 100,
    correctResponse: 'the answer',
    delta: clue.value ?? 0,
    ...overrides,
  };
}

function loaded(): GameState {
  return gameReducer(initialState, { type: 'boardLoaded', board });
}

describe('gameReducer', () => {
  it('moves to board phase when the board loads', () => {
    const state = loaded();
    expect(state.phase).toBe('board');
    expect(state.score).toBe(0);
  });

  it('records load failures', () => {
    const state = gameReducer(initialState, { type: 'loadFailed', message: 'down' });
    expect(state.phase).toBe('error');
    expect(state.error).toBe('down');
  });

  it('opens a clue on selection', () => {
    const state = gameReducer(loaded(), { type: 'clueSelected', clueId: 1 });
    expect(state.phase).toBe('clue');
    expect(state.activeClueId).toBe(1);
  });

  it('adds the value on a correct answer', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 1 });
    state = gameReducer(state, { type: 'clueResolved', result: makeResult(makeClue(1, 200)) });
    expect(state.score).toBe(200);
  });

  it('subtracts the value on a wrong answer', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 2 });
    state = gameReducer(state, {
      type: 'clueResolved',
      result: makeResult(makeClue(2, 400), { correct: false, delta: -400 }),
    });
    expect(state.score).toBe(-400);
  });

  it('scores zero on a pass', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 1 });
    state = gameReducer(state, {
      type: 'clueResolved',
      result: makeResult(makeClue(1, 200), { guess: null, correct: false, delta: 0 }),
    });
    expect(state.score).toBe(0);
    expect(state.results[1].guess).toBeNull();
  });

  it('returns to the board after closing an unfinished game', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 1 });
    state = gameReducer(state, { type: 'clueResolved', result: makeResult(makeClue(1, 200)) });
    state = gameReducer(state, { type: 'clueClosed' });
    expect(state.phase).toBe('board');
    expect(state.activeClueId).toBeNull();
  });

  it('ignores selecting an already-played clue', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 1 });
    state = gameReducer(state, { type: 'clueResolved', result: makeResult(makeClue(1, 200)) });
    state = gameReducer(state, { type: 'clueClosed' });
    const again = gameReducer(state, { type: 'clueSelected', clueId: 1 });
    expect(again).toBe(state);
  });

  it('goes to summary when the last clue closes', () => {
    let state = loaded();
    for (const clue of [makeClue(1, 200), makeClue(2, 400), makeClue(3, 200)]) {
      state = gameReducer(state, { type: 'clueSelected', clueId: clue.id });
      state = gameReducer(state, { type: 'clueResolved', result: makeResult(clue) });
      state = gameReducer(state, { type: 'clueClosed' });
    }
    expect(state.phase).toBe('summary');
    expect(state.score).toBe(800);
  });

  it('ends the game early from the board', () => {
    const state = gameReducer(loaded(), { type: 'gameEnded' });
    expect(state.phase).toBe('summary');
  });

  it('restart returns to loading with a clean slate', () => {
    let state = gameReducer(loaded(), { type: 'clueSelected', clueId: 1 });
    state = gameReducer(state, { type: 'clueResolved', result: makeResult(makeClue(1, 200)) });
    state = gameReducer(state, { type: 'restarted' });
    expect(state).toEqual(initialState);
  });

  it('counts total clues across categories', () => {
    expect(totalClues(board)).toBe(3);
  });
});
