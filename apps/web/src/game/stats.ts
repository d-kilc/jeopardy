import type { ClueResult } from './types';

export interface GameRecord {
  playedAt: string; // ISO timestamp
  /** 'random' seeded board, or an aired episode identified by its date. */
  mode: 'random' | 'episode';
  episodeDate: string | null;
  score: number;
  /** Coryat score: board values only — wagering skill factored out.
   * Correct adds the board value, wrong subtracts it (Daily Doubles count at
   * their board value, not the wager); Final Jeopardy! is excluded. */
  coryat: number;
  right: number;
  wrong: number;
  passed: number;
  /** Per-category tallies for strength/weakness analysis. */
  categories: Record<string, { right: number; total: number }>;
}

const STORAGE_KEY = 'jeopardy.stats.v1';
const MAX_GAMES = 200;

export function buildRecord(
  review: ClueResult[],
  score: number,
  episodeDate: string | null = null,
): GameRecord {
  const record: GameRecord = {
    playedAt: new Date().toISOString(),
    mode: episodeDate ? 'episode' : 'random',
    episodeDate,
    score,
    coryat: 0,
    right: 0,
    wrong: 0,
    passed: 0,
    categories: {},
  };
  for (const result of review) {
    const isFinal = result.clue.round === 3;
    const boardValue = result.clue.value ?? 0;
    if (result.correct) {
      record.right += 1;
      if (!isFinal) record.coryat += boardValue;
    } else if (result.guess === null && result.delta === 0) {
      record.passed += 1;
    } else {
      record.wrong += 1;
      if (!isFinal) record.coryat -= boardValue;
    }
    if (!isFinal) {
      const tally = (record.categories[result.category] ??= { right: 0, total: 0 });
      tally.total += 1;
      if (result.correct) tally.right += 1;
    }
  }
  return record;
}

export function loadGames(): GameRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GameRecord[]) : [];
  } catch {
    return [];
  }
}

export function recordGame(record: GameRecord): void {
  try {
    const games = [record, ...loadGames()].slice(0, MAX_GAMES);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
  } catch {
    // Storage unavailable — stats are best-effort.
  }
}

export function playedEpisodes(games: GameRecord[]): Map<string, GameRecord> {
  const map = new Map<string, GameRecord>();
  // Games are stored newest-first; keep the first (most recent) per episode.
  for (const game of games) {
    if (game.episodeDate && !map.has(game.episodeDate)) map.set(game.episodeDate, game);
  }
  return map;
}

export function resetStats(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable — nothing to reset.
  }
}

export interface CategoryStrength {
  category: string;
  right: number;
  total: number;
  rate: number;
}

export interface StatsSummary {
  games: number;
  bestScore: number;
  averageScore: number;
  averageCoryat: number;
  strongest: CategoryStrength[];
  weakest: CategoryStrength[];
}

const MIN_ATTEMPTS = 3;

export function summarize(games: GameRecord[]): StatsSummary | null {
  if (games.length === 0) return null;
  const combined: Record<string, { right: number; total: number }> = {};
  for (const game of games) {
    for (const [category, tally] of Object.entries(game.categories)) {
      const entry = (combined[category] ??= { right: 0, total: 0 });
      entry.right += tally.right;
      entry.total += tally.total;
    }
  }
  const strengths: CategoryStrength[] = Object.entries(combined)
    .filter(([, tally]) => tally.total >= MIN_ATTEMPTS)
    .map(([category, tally]) => ({ category, ...tally, rate: tally.right / tally.total }))
    .sort((a, b) => b.rate - a.rate || b.total - a.total);
  return {
    games: games.length,
    bestScore: Math.max(...games.map((g) => g.score)),
    averageScore: Math.round(games.reduce((n, g) => n + g.score, 0) / games.length),
    averageCoryat: Math.round(games.reduce((n, g) => n + g.coryat, 0) / games.length),
    strongest: strengths.slice(0, 5),
    weakest: strengths.slice(-5).reverse(),
  };
}
