// Sign-in state for the app.
//
// The provider owns the token lifecycle: restore on load, refresh before
// expiry, and hand a fresh token to the API client on demand. Components ask
// for `account`, never for tokens.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { AccountsUnavailableError, NotInvitedError, accountApi, setTokenProvider } from '@/api';
import { authorizeUrl, logoutUrl } from './config';
import { challengeFor, createState, createVerifier, rememberHandshake } from './pkce';
import * as tokens from './tokens';

export interface SignedInUser {
  email: string | null;
  name: string | null;
}

/**
 * Signed in and a member are different states (ADR 0007): anyone with a Google
 * account can get a token, but only a redeemed invite creates an account.
 * Conflating them drops an authenticated non-member into an app where every
 * request 403s, which reads as "the site is broken".
 */
export type Membership = 'unknown' | 'member' | 'not-a-member' | 'signed-out' | 'unavailable';

export interface AuthState {
  /** null when signed out; undefined while restoring on first paint. */
  user: SignedInUser | null | undefined;
  signIn: () => Promise<void>;
  signOut: () => void;
  /** A valid ID token, refreshing if needed. null when signed out. */
  getToken: () => Promise<string | null>;
  onSignedIn: (stored: tokens.StoredTokens) => void;
  /** Checked once per sign-in here, not per navigation. */
  membership: Membership;
  /** Call after redeeming an invite, so the guard sees the new state. */
  recheckMembership: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

function toUser(idToken: string): SignedInUser | null {
  const claims = tokens.readClaims(idToken);
  if (!claims) return null;
  return { email: claims.email ?? null, name: claims.name ?? null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<tokens.StoredTokens | null | undefined>(undefined);
  const [membership, setMembership] = useState<Membership>('unknown');
  const [membershipNonce, setMembershipNonce] = useState(0);

  useEffect(() => {
    setStored(tokens.load());
  }, []);

  const onSignedIn = useCallback((next: tokens.StoredTokens) => {
    tokens.save(next);
    setStored(next);
  }, []);

  const signOut = useCallback(() => {
    tokens.clear();
    setStored(null);
    // Ending the Cognito session too, so "sign out" doesn't leave the hosted
    // UI ready to sign the same person straight back in without a prompt.
    window.location.assign(logoutUrl());
  }, []);

  const signIn = useCallback(async () => {
    const verifier = createVerifier();
    const state = createState();
    rememberHandshake(verifier, state);
    window.location.assign(authorizeUrl(await challengeFor(verifier), state));
  }, []);

  const getToken = useCallback(async () => {
    const current = stored ?? tokens.load();
    if (!current) return null;
    if (!tokens.isExpired(current)) return current.idToken;
    try {
      const refreshed = await tokens.refresh(current);
      tokens.save(refreshed);
      setStored(refreshed);
      return refreshed.idToken;
    } catch {
      // The refresh token is gone or revoked — this is a sign-out, not an
      // error to surface. Don't redirect: a background refresh failing should
      // not yank someone out of a game.
      tokens.clear();
      setStored(null);
      return null;
    }
  }, [stored]);

  // The API client needs a token for every request now that the app is
  // private (ADR 0007). Registering it here keeps api.ts free of React.
  useEffect(() => {
    setTokenProvider(getToken);
    return () => setTokenProvider(null);
  }, [getToken]);

  const recheckMembership = useCallback(() => setMembershipNonce((n) => n + 1), []);

  useEffect(() => {
    if (stored === undefined) return;
    if (stored === null) {
      setMembership('signed-out');
      return;
    }
    let cancelled = false;
    setMembership('unknown');
    void (async () => {
      try {
        const token = await getToken();
        if (!token) {
          if (!cancelled) setMembership('signed-out');
          return;
        }
        await accountApi.me(token);
        if (!cancelled) setMembership('member');
      } catch (error) {
        if (cancelled) return;
        // 403 is the expected answer for someone who hasn't redeemed an
        // invite — information, not a failure.
        if (error instanceof NotInvitedError) setMembership('not-a-member');
        else if (error instanceof AccountsUnavailableError) setMembership('unavailable');
        else setMembership('unavailable');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stored, getToken, membershipNonce]);

  const value = useMemo<AuthState>(
    () => ({
      user: stored === undefined ? undefined : stored ? toUser(stored.idToken) : null,
      signIn,
      signOut,
      getToken,
      onSignedIn,
      membership,
      recheckMembership,
    }),
    [stored, signIn, signOut, getToken, onSignedIn, membership, recheckMembership],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
