import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  challengeFor,
  createState,
  createVerifier,
  rememberHandshake,
  takeHandshake,
} from './pkce';
import * as tokens from './tokens';

describe('PKCE', () => {
  beforeEach(() => sessionStorage.clear());

  it('generates a verifier long enough for the spec', () => {
    // RFC 7636 requires 43-128 characters.
    const verifier = createVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
  });

  it('generates a different verifier every time', () => {
    const verifiers = new Set(Array.from({ length: 20 }, () => createVerifier()));
    expect(verifiers.size).toBe(20);
  });

  it('produces a url-safe challenge that is not the verifier', () => {
    // Sending the plain verifier as the challenge defeats PKCE entirely.
    return challengeFor('a-test-verifier').then((challenge) => {
      expect(challenge).not.toBe('a-test-verifier');
      expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    });
  });

  it('hashes deterministically so the exchange can be verified', async () => {
    expect(await challengeFor('same')).toBe(await challengeFor('same'));
    expect(await challengeFor('one')).not.toBe(await challengeFor('two'));
  });

  it('clears the handshake as it reads it', () => {
    // A verifier left behind is a replay opportunity.
    rememberHandshake('v', 's');
    expect(takeHandshake()).toEqual({ verifier: 'v', state: 's', returnTo: null });
    expect(takeHandshake()).toEqual({ verifier: null, state: null, returnTo: null });
  });

  it('carries the return destination across the round trip', () => {
    // Sign-in is a full-page trip to Cognito. An invite link keeps its code in
    // the query string, and a new invitee is by definition not signed in yet,
    // so losing this means losing the code.
    rememberHandshake('v', 's', '/join?code=WELCOME');
    expect(takeHandshake().returnTo).toBe('/join?code=WELCOME');
  });

  it('forgets a stale destination from an earlier attempt', () => {
    rememberHandshake('v', 's', '/join?code=OLD');
    rememberHandshake('v2', 's2');
    expect(takeHandshake().returnTo).toBeNull();
  });

  it.each(['https://evil.example/steal', '//evil.example/steal', 'javascript:alert(1)'])(
    'refuses %s as a return destination',
    (hostile) => {
      // This value is handed to navigate(), so anything but a same-origin path
      // would turn sign-in into an open redirect.
      rememberHandshake('v', 's', hostile);
      expect(takeHandshake().returnTo).toBeNull();
    },
  );

  it('generates unpredictable state values', () => {
    const states = new Set(Array.from({ length: 20 }, () => createState()));
    expect(states.size).toBe(20);
  });
});

describe('stored tokens', () => {
  const valid = { idToken: 'a.b.c', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 };

  beforeEach(() => localStorage.clear());

  it('round-trips through storage', () => {
    tokens.save(valid);
    expect(tokens.load()).toEqual(valid);
  });

  it('treats corrupt storage as signed out rather than crashing', () => {
    localStorage.setItem('jeopardy.auth.tokens.v1', '{not json');
    expect(tokens.load()).toBeNull();
  });

  it('rejects a stored shape missing required fields', () => {
    localStorage.setItem('jeopardy.auth.tokens.v1', JSON.stringify({ idToken: 'x' }));
    expect(tokens.load()).toBeNull();
  });

  it('clears on sign-out', () => {
    tokens.save(valid);
    tokens.clear();
    expect(tokens.load()).toBeNull();
  });

  it('counts a token as expired before it actually expires', () => {
    // Refreshing with a margin stops a request racing the clock mid-flight.
    const almost = { ...valid, expiresAt: Date.now() + 30_000 };
    expect(tokens.isExpired(almost)).toBe(true);
    expect(tokens.isExpired(valid)).toBe(false);
  });

  it('reads display claims without verifying', () => {
    const payload = btoa(JSON.stringify({ sub: 'google_1', email: 'a@b.c', name: 'A', exp: 1 }));
    const claims = tokens.readClaims(`header.${payload}.signature`);
    expect(claims?.email).toBe('a@b.c');
    expect(claims?.name).toBe('A');
  });

  it('returns null for a token it cannot read', () => {
    expect(tokens.readClaims('nonsense')).toBeNull();
    expect(tokens.readClaims('a.!!!.c')).toBeNull();
  });
});

describe('refreshing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('keeps the old refresh token when the response omits one', async () => {
    // Cognito does not return a new refresh token on refresh; dropping it
    // would sign the user out at the next expiry.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id_token: 'new.id.token', expires_in: 3600 }),
      }),
    );
    const refreshed = await tokens.refresh({
      idToken: 'old',
      refreshToken: 'keep-me',
      expiresAt: 0,
    });
    expect(refreshed.idToken).toBe('new.id.token');
    expect(refreshed.refreshToken).toBe('keep-me');
    expect(refreshed.expiresAt).toBeGreaterThan(Date.now());
  });

  it('fails when there is no refresh token to present', async () => {
    await expect(
      tokens.refresh({ idToken: 'x', refreshToken: null, expiresAt: 0 }),
    ).rejects.toThrow();
  });

  it('surfaces a rejected refresh so the caller can sign out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    await expect(
      tokens.refresh({ idToken: 'x', refreshToken: 'revoked', expiresAt: 0 }),
    ).rejects.toThrow();
  });
});
