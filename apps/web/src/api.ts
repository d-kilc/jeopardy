// Typed client for the FastAPI backend. In dev, Vite proxies /api to :8000.

export interface Health {
  status: string;
  clue_count: number | null;
}

export interface Clue {
  id: number;
  round: number;
  value: number | null;
  category: string;
  comments: string | null;
  clue_text: string;
  air_date: string | null;
  daily_double: boolean;
}

export interface FinalClue {
  id: number;
  category: string;
  comments: string | null;
  clue_text: string;
}

export interface CategoryBoard {
  category: string;
  clues: Clue[];
}

export interface Board {
  round: number;
  categories: CategoryBoard[];
}

export interface AnswerCheck {
  correct: boolean;
  score: number;
  correct_response: string;
}

/** A signed-in caller who has not redeemed an invite (403). */
export class NotInvitedError extends Error {}
/** No valid token — the caller must sign in (401). */
export class NotSignedInError extends Error {}
/** Accounts are not provisioned on the server (503). */
export class AccountsUnavailableError extends Error {}

/**
 * Supplies the current ID token. Registered by AuthProvider so this module
 * doesn't import React state, and so tests can drive it directly.
 *
 * The app is private (ADR 0007): every clue endpoint requires a member, so
 * these requests carry a token too — not just the account ones.
 */
let tokenProvider: (() => Promise<string | null>) | null = null;

/**
 * Every API answer depends on who is asking, and the URL does not say who, so
 * the browser's HTTP cache must never answer for the server. It did once: a
 * cached `/api/me` replayed "not a member" to the account's owner for days.
 * The API sends `Cache-Control: no-store` too; this holds even when something
 * between the two rewrites the response, and it reads past entries already
 * poisoned in someone's cache.
 */
const NEVER_CACHED: RequestCache = 'no-store';

export function setTokenProvider(provider: (() => Promise<string | null>) | null): void {
  tokenProvider = provider;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = tokenProvider ? await tokenProvider() : null;
  const response = await fetch(path, {
    ...init,
    cache: NEVER_CACHED,
    headers: token ? { ...init?.headers, Authorization: `Bearer ${token}` } : init?.headers,
  });
  if (!response.ok) {
    if (response.status === 401) throw new NotSignedInError('Sign-in required');
    if (response.status === 403) throw new NotInvitedError('This account needs an invite');
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail ?? `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export interface SeasonInfo {
  season: number;
  episodes: number;
  first_aired: string;
  last_aired: string;
}

export interface EpisodeInfo {
  air_date: string;
  clue_count: number;
  categories: number;
  complete: boolean;
}

export interface BoardOptions {
  era?: 'modern' | 'classic' | 'all';
  seed?: string;
  date?: string;
}

export interface Account {
  email: string | null;
  display_name: string | null;
  created_at: string;
  game_count: number;
}

export interface CategoryStrength {
  category: string;
  right: number;
  total: number;
}

export interface ServerGame {
  id: number;
  played_at: string;
  mode: 'random' | 'episode';
  episode_date: string | null;
  score: number;
  coryat: number;
  right: number;
  wrong: number;
  passed: number;
  categories: Record<string, CategoryStrength>;
}

export interface RecordGameBody {
  mode: 'random' | 'episode';
  episode_date?: string | null;
  score: number;
  coryat: number;
  right: number;
  wrong: number;
  passed: number;
  categories: Record<string, { right: number; total: number }>;
  played_at?: string;
}

async function authed<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: NEVER_CACHED,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
  if (response.status === 401) throw new NotSignedInError('Sign-in required');
  if (response.status === 403) throw new NotInvitedError('This account needs an invite');
  if (response.status === 503) throw new AccountsUnavailableError('Accounts are unavailable');
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const accountApi = {
  me: (token: string) => authed<Account>('/api/me', token),
  join: (token: string, code: string) =>
    authed<Account>('/api/account', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    }),
  games: (token: string) => authed<ServerGame[]>('/api/games', token),
  recordGame: (token: string, body: RecordGameBody) =>
    authed<{ id: number }>('/api/games', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  stats: (token: string) => authed<CategoryStrength[]>('/api/stats', token),
  resetHistory: (token: string) => authed<void>('/api/games', token, { method: 'DELETE' }),
};

export const api = {
  health: () => request<Health>('/api/health'),
  board: (round = 1, options: BoardOptions = {}) => {
    const params = new URLSearchParams({ round: String(round) });
    if (options.date) params.set('date', options.date);
    else {
      if (options.era) params.set('era', options.era);
      if (options.seed) params.set('seed', options.seed);
    }
    return request<Board>(`/api/board?${params}`);
  },
  final: (options: { seed?: string; date?: string } = {}) => {
    const params = new URLSearchParams();
    if (options.date) params.set('date', options.date);
    else if (options.seed) params.set('seed', options.seed);
    const query = params.toString();
    return request<FinalClue>(query ? `/api/final?${query}` : '/api/final');
  },
  seasons: () => request<SeasonInfo[]>('/api/seasons'),
  episodes: (season: number) => request<EpisodeInfo[]>(`/api/episodes?season=${season}`),
  checkAnswer: (clueId: number, guess: string) =>
    request<AnswerCheck>('/api/check-answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clue_id: clueId, guess }),
    }),
};
