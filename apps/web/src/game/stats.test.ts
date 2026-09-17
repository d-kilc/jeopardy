import { beforeEach, describe, expect, it } from 'vitest';
import type { Clue } from '../api';
import { buildRecord, loadGames, playedEpisodes, recordGame, resetStats, summarize } from './stats';
import type { ClueResult } from './types';

function makeResult(
  overrides: Partial<ClueResult> & { value?: number; round?: number },
): ClueResult {
  const { value = 200, round = 1, ...rest } = overrides;
  const clue: Clue = {
    id: Math.floor(Math.random() * 1e9),
    round,
    value: round === 3 ? null : value,
    category: rest.category ?? 'HISTORY',
    comments: null,
    clue_text: 'x',
    air_date: null,
    daily_double: false,
  };
  return {
    clue,
    category: rest.category ?? 'HISTORY',
    guess: 'g',
    correct: false,
    similarity: 0,
    correctResponse: 'r',
    stake: value,
    delta: 0,
    ...rest,
  };
}

describe('buildRecord', () => {
  it('counts an overruled answer as right, in the tally and the Coryat', () => {
    // "Close enough" exists to fix the matcher, so a stats page that still
    // showed the answer as wrong would defeat the point of the button.
    const review: ClueResult[] = [
      makeResult({ correct: true, overridden: true, value: 400, delta: 400, category: 'OPERA' }),
      makeResult({ correct: false, value: 200, delta: -200, category: 'OPERA' }),
    ];
    const record = buildRecord(review, 200);
    expect(record.right).toBe(1);
    expect(record.wrong).toBe(1);
    expect(record.coryat).toBe(400 - 200);
    expect(record.categories.OPERA).toEqual({ right: 1, total: 2 });
  });

  it('computes the Coryat score from board values, excluding Final', () => {
    const review: ClueResult[] = [
      makeResult({ correct: true, value: 200, delta: 200 }), // +200
      makeResult({ correct: false, value: 400, delta: -400 }), // -400
      makeResult({ guess: null, correct: false, value: 600, delta: 0 }), // pass: 0
      // Daily Double: wagered 1000 on a $400 clue — Coryat counts the board value
      makeResult({ correct: true, value: 400, stake: 1000, delta: 1000 }),
      // Final Jeopardy: excluded from Coryat entirely
      makeResult({ correct: true, round: 3, stake: 500, delta: 500 }),
    ];
    const record = buildRecord(review, 1300);
    expect(record.coryat).toBe(200 - 400 + 400);
    expect(record.score).toBe(1300);
    expect(record.right).toBe(3);
    expect(record.wrong).toBe(1);
    expect(record.passed).toBe(1);
  });

  it('tallies categories excluding Final', () => {
    const review = [
      makeResult({ category: 'SCIENCE', correct: true }),
      makeResult({ category: 'SCIENCE', correct: false }),
      makeResult({ category: 'FINAL CAT', round: 3, correct: true }),
    ];
    const record = buildRecord(review, 0);
    expect(record.categories).toEqual({ SCIENCE: { right: 1, total: 2 } });
  });
});

describe('storage and summary', () => {
  beforeEach(() => localStorage.clear());

  it('records and reloads games, newest first', () => {
    recordGame(buildRecord([makeResult({ correct: true, delta: 200 })], 200));
    recordGame(buildRecord([], 0));
    const games = loadGames();
    expect(games).toHaveLength(2);
    expect(games[1].score).toBe(200);
  });

  it('survives corrupt storage', () => {
    localStorage.setItem('jeopardy.stats.v1', '{nope');
    expect(loadGames()).toEqual([]);
  });

  it('summarizes averages and category strengths with a minimum attempt count', () => {
    const strong = Array.from({ length: 3 }, () =>
      makeResult({ category: 'STRONG', correct: true, value: 200, delta: 200 }),
    );
    const weak = Array.from({ length: 3 }, () =>
      makeResult({ category: 'WEAK', correct: false, value: 200, delta: -200 }),
    );
    const rare = [makeResult({ category: 'RARE', correct: true })];
    recordGame(buildRecord([...strong, ...weak, ...rare], 0));
    const summary = summarize(loadGames())!;
    expect(summary.games).toBe(1);
    expect(summary.averageCoryat).toBe(200); // +600 strong, -600 weak, +200 rare
    expect(summary.strongest[0].category).toBe('STRONG');
    expect(summary.weakest[0].category).toBe('WEAK');
    // RARE has under 3 attempts — excluded from strengths
    expect(summary.strongest.map((s) => s.category)).not.toContain('RARE');
  });

  it('returns null with no games', () => {
    expect(summarize([])).toBeNull();
  });

  it('records episode identity and finds played episodes', () => {
    recordGame(buildRecord([makeResult({ correct: true, delta: 200 })], 200, '2003-09-08'));
    recordGame(buildRecord([], 0));
    const games = loadGames();
    expect(games[1].mode).toBe('episode');
    expect(games[0].mode).toBe('random');
    const played = playedEpisodes(games);
    expect(played.get('2003-09-08')?.score).toBe(200);
    expect(played.size).toBe(1);
  });

  it('resetStats wipes history', () => {
    recordGame(buildRecord([], 0));
    resetStats();
    expect(loadGames()).toEqual([]);
  });
});
