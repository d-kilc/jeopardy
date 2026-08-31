import { beforeEach, describe, expect, it, vi } from 'vitest';

import { importLocalGames, localGameCount, toBody, toRecord } from './history';
import { loadGames, type GameRecord } from './stats';

const localGame: GameRecord = {
  playedAt: '2026-01-15T10:00:00Z',
  mode: 'random',
  episodeDate: null,
  score: 1200,
  coryat: 1000,
  right: 3,
  wrong: 1,
  passed: 0,
  categories: { SCIENCE: { right: 2, total: 3 } },
};

function storeLocal(games: GameRecord[]) {
  localStorage.setItem('jeopardy.stats.v1', JSON.stringify(games));
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('translating between server and client shapes', () => {
  it('round-trips a random game', () => {
    const body = toBody(localGame);
    expect(body.mode).toBe('random');
    expect(body.categories).toEqual({ SCIENCE: { right: 2, total: 3 } });
    // The API requires the played date so imported games keep their real
    // timestamps instead of all landing as "today".
    expect(body.played_at).toBe('2026-01-15T10:00:00Z');
  });

  it('omits episode_date for random games', () => {
    // The API rejects a date on a random game, mirroring a database CHECK, so
    // sending null would 422 the whole import.
    expect('episode_date' in toBody(localGame)).toBe(false);
  });

  it('includes episode_date for episode games', () => {
    const body = toBody({ ...localGame, mode: 'episode', episodeDate: '2003-09-08' });
    expect(body.episode_date).toBe('2003-09-08');
  });

  it('converts a server game back into the shape the stats helpers expect', () => {
    const record = toRecord({
      id: 7,
      played_at: '2026-02-01T00:00:00Z',
      mode: 'episode',
      episode_date: '2003-09-08',
      score: 900,
      coryat: 800,
      right: 2,
      wrong: 2,
      passed: 1,
      categories: { OPERA: { category: 'OPERA', right: 1, total: 4 } },
    });
    expect(record.episodeDate).toBe('2003-09-08');
    expect(record.categories).toEqual({ OPERA: { right: 1, total: 4 } });
  });
});

describe('importing legacy local games', () => {
  it('counts what is waiting', () => {
    storeLocal([localGame, { ...localGame, score: 400 }]);
    expect(localGameCount()).toBe(2);
  });

  it('uploads every game and then clears local storage', async () => {
    storeLocal([localGame, { ...localGame, score: 400 }]);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 1 }) });
    vi.stubGlobal('fetch', fetchMock);

    expect(await importLocalGames('token')).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Clearing is what makes a second sign-in idempotent.
    expect(loadGames()).toEqual([]);
  });

  it('uploads oldest first so server ordering matches play order', async () => {
    const older = { ...localGame, playedAt: '2026-01-01T00:00:00Z' };
    const newer = { ...localGame, playedAt: '2026-02-01T00:00:00Z' };
    // Local storage keeps games newest-first.
    storeLocal([newer, older]);
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)).played_at);
        return Promise.resolve({ ok: true, json: async () => ({ id: 1 }) });
      }),
    );

    await importLocalGames('token');
    expect(sent).toEqual(['2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z']);
  });

  it('keeps local games when an upload fails', async () => {
    // The failure that would actually hurt: clearing local storage after a
    // partial import would destroy history that never reached the server.
    storeLocal([localGame, { ...localGame, score: 400 }]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));

    await expect(importLocalGames('token')).rejects.toThrow();
    expect(loadGames()).toHaveLength(2);
  });

  it('does nothing when there is nothing to import', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await importLocalGames('token')).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
