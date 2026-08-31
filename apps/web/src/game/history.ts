// Game history, server-backed.
//
// The app is private (ADR 0007) and every player is signed in, so the server
// is the source of truth for history (ADR 0004). localStorage survives only as
// legacy data waiting to be imported — see `takeLocalGames`.

import { accountApi, type RecordGameBody, type ServerGame } from '@/api';
import { loadGames, resetStats, type GameRecord } from '@/game/stats';

/** Server shape → the shape every existing pure helper already understands. */
export function toRecord(game: ServerGame): GameRecord {
  const categories: GameRecord['categories'] = {};
  for (const [name, tally] of Object.entries(game.categories)) {
    categories[name] = { right: tally.right, total: tally.total };
  }
  return {
    playedAt: game.played_at,
    mode: game.mode,
    episodeDate: game.episode_date,
    score: game.score,
    coryat: game.coryat,
    right: game.right,
    wrong: game.wrong,
    passed: game.passed,
    categories,
  };
}

export function toBody(record: GameRecord): RecordGameBody {
  const categories: RecordGameBody['categories'] = {};
  for (const [name, tally] of Object.entries(record.categories)) {
    categories[name] = { right: tally.right, total: tally.total };
  }
  const body: RecordGameBody = {
    mode: record.mode,
    score: record.score,
    coryat: record.coryat,
    right: record.right,
    wrong: record.wrong,
    passed: record.passed,
    categories,
    // Imported games keep the date they were actually played, so a decade of
    // history doesn't all land as "today".
    played_at: record.playedAt,
  };
  // The API rejects a date on a random game and requires one on an episode
  // game, mirroring a database CHECK — so include the field only when the mode
  // calls for it rather than sending null.
  if (record.mode === 'episode') body.episode_date = record.episodeDate;
  return body;
}

export async function fetchHistory(token: string): Promise<GameRecord[]> {
  return (await accountApi.games(token)).map(toRecord);
}

/**
 * Legacy games from before accounts existed, if any.
 *
 * Read separately from the import itself so the UI can offer the choice
 * rather than silently uploading someone's history.
 */
export function localGameCount(): number {
  return loadGames().length;
}

/**
 * Upload legacy local games, then clear them.
 *
 * Clearing is what makes this idempotent: a second import has nothing left to
 * send, so signing in again cannot duplicate history. Local storage is only
 * cleared after every upload succeeds — a partial import that dropped the
 * source would lose games permanently.
 */
export async function importLocalGames(token: string): Promise<number> {
  const games = loadGames();
  if (games.length === 0) return 0;
  // Oldest first, so the server's ordering matches how they were played.
  for (const game of [...games].reverse()) {
    await accountApi.recordGame(token, toBody(game));
  }
  resetStats();
  return games.length;
}
