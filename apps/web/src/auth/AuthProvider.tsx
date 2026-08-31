// Sign-in state for the app.
//
// The provider owns the token lifecycle: restore on load, refresh before
// expiry, and hand a fresh token to the API client on demand. Components ask
// for `account`, never for tokens.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { setTokenProvider } from '@/api';
import { authorizeUrl, logoutUrl } from './config';
import { challengeFor, createState, createVerifier, rememberHandshake } from './pkce';
import * as tokens from './tokens';

export interface SignedInUser {
  email: string | null;
  name: string | null;
}

export interface AuthState {
  /** null when signed out; undefined while restoring on first paint. */
  user: SignedInUser | null | undefined;
  signIn: () => Promise<void>;
  signOut: () => void;
  /** A valid ID token, refreshing if needed. null when signed out. */
  getToken: () => Promise<string | null>;
  onSignedIn: (stored: tokens.StoredTokens) => void;
}

const AuthContext = createContext<AuthState | null>(null);

function toUser(idToken: string): SignedInUser | null {
  const claims = tokens.readClaims(idToken);
  if (!claims) return null;
  return { email: claims.email ?? null, name: claims.name ?? null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<tokens.StoredTokens | null | undefined>(undefined);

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

  const value = useMemo<AuthState>(
    () => ({
      user: stored === undefined ? undefined : stored ? toUser(stored.idToken) : null,
      signIn,
      signOut,
      getToken,
      onSignedIn,
    }),
    [stored, signIn, signOut, getToken, onSignedIn],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
