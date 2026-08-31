// Token storage and refresh.
//
// Tokens live in localStorage so a sign-in survives a reload and a new tab.
// The tradeoff is explicit: localStorage is readable by any script running on
// this origin, so an XSS bug becomes account access for as long as the refresh
// token is valid. The alternative — a cookie-based backend-for-frontend — is
// meaningfully more infrastructure than an invite-only hobby app warrants.
// If this app ever holds anything worth stealing, that is the upgrade path.

import { authConfig, redirectUri, tokenEndpoint } from './config';

const STORAGE_KEY = 'jeopardy.auth.tokens.v1';
/** Refresh this far before actual expiry so a request never races the clock. */
const REFRESH_MARGIN_MS = 60_000;

export interface StoredTokens {
  idToken: string;
  refreshToken: string | null;
  /** Epoch ms. Derived from expires_in at the time of exchange. */
  expiresAt: number;
}

export interface TokenClaims {
  sub: string;
  email?: string;
  name?: string;
  exp: number;
}

/**
 * Read the claims out of a token WITHOUT verifying it.
 *
 * This is display only — whose name to show in the header. The browser cannot
 * verify a signature meaningfully (it would be checking a token it already
 * holds against a key it fetched over the same channel). The API is the only
 * thing that decides whether a token is genuine; nothing here grants access.
 */
export function readClaims(idToken: string): TokenClaims | null {
  const payload = idToken.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as TokenClaims;
    return typeof claims.sub === 'string' ? claims : null;
  } catch {
    return null;
  }
}

export function load(): StoredTokens | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (typeof parsed.idToken !== 'string' || typeof parsed.expiresAt !== 'number') return null;
    return {
      idToken: parsed.idToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    // Corrupt storage should sign you out, never crash the app.
    return null;
  }
}

export function save(tokens: StoredTokens): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Private browsing can refuse writes; sign-in still works for this page.
  }
}

export function clear(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to do */
  }
}

export function isExpired(tokens: StoredTokens, now = Date.now()): boolean {
  return tokens.expiresAt - REFRESH_MARGIN_MS <= now;
}

interface TokenResponse {
  id_token: string;
  refresh_token?: string;
  expires_in: number;
}

function toStored(response: TokenResponse, previousRefresh: string | null): StoredTokens {
  return {
    idToken: response.id_token,
    // A refresh exchange doesn't return a new refresh token; keep the old one
    // or the next refresh has nothing to present.
    refreshToken: response.refresh_token ?? previousRefresh,
    expiresAt: Date.now() + response.expires_in * 1000,
  };
}

async function post(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) throw new Error(`Token request failed (${response.status})`);
  return (await response.json()) as TokenResponse;
}

/** Exchange the authorization code for tokens, proving the PKCE verifier. */
export async function exchangeCode(code: string, verifier: string): Promise<StoredTokens> {
  return toStored(
    await post(
      new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: authConfig.clientId,
        code,
        redirect_uri: redirectUri(),
        code_verifier: verifier,
      }),
    ),
    null,
  );
}

export async function refresh(tokens: StoredTokens): Promise<StoredTokens> {
  if (!tokens.refreshToken) throw new Error('No refresh token');
  return toStored(
    await post(
      new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: authConfig.clientId,
        refresh_token: tokens.refreshToken,
      }),
    ),
    tokens.refreshToken,
  );
}
