// Sign-in state for the app.
//
// The provider owns the token lifecycle: restore on load, refresh before
// expiry, and hand a fresh token to the API client on demand. Components ask
// for `account`, never for tokens.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { NotInvitedError, NotSignedInError, accountApi, setTokenProvider } from '@/api';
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
  /**
   * Record that the caller is now a member. The join endpoint returning an
   * account *is* the answer — the server just created the row — so asking
   * again would only leave a stale "not a member" in place long enough for
   * the guard to turn them around mid-redirect.
   */
  confirmMember: () => void;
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

  useEffect(() => {
    setStored(tokens.load());
  }, []);

  const onSignedIn = useCallback((next: tokens.StoredTokens) => {
    tokens.save(next);
    setStored(next);
  }, []);

  /**
   * The session is over: forget it here, without leaving the page. Dropping
   * the tokens is what turns `user` null, so the nav and the page change
   * together — neither can say "signed in" once the other has stopped.
   */
  const endSession = useCallback(() => {
    tokens.clear();
    setStored(null);
  }, []);

  const signOut = useCallback(() => {
    endSession();
    // Ending the Cognito session too, so "sign out" doesn't leave the hosted
    // UI ready to sign the same person straight back in without a prompt.
    window.location.assign(logoutUrl());
  }, [endSession]);

  const signIn = useCallback(async () => {
    const verifier = createVerifier();
    const state = createState();
    // Where they are now, so the round trip through Cognito can put them back.
    // An invite link is the case that matters: its code lives in the query
    // string, and a new invitee is by definition not signed in yet.
    rememberHandshake(verifier, state, window.location.pathname + window.location.search);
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
      endSession();
      return null;
    }
  }, [stored, endSession]);

  // The API client needs a token for every request now that the app is
  // private (ADR 0007). Registering it here keeps api.ts free of React.
  useEffect(() => {
    setTokenProvider(getToken);
    return () => setTokenProvider(null);
  }, [getToken]);

  // Membership belongs to the *person*, not the token. Keying the check on the
  // account subject is what keeps an hourly token refresh — which replaces the
  // token while `sub` stays put — from re-running the check and blanking the
  // app behind the guard.
  const subject = useMemo(() => {
    if (stored === undefined) return undefined;
    return stored ? (tokens.readClaims(stored.idToken)?.sub ?? null) : null;
  }, [stored]);

  // Read through a ref so refreshing a token does not re-fire the effect: this
  // wants the current way to get a token, not a reason to ask again.
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);

  /** The subject the current answer describes, so a different one invalidates it. */
  const answeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (subject === undefined) return;
    if (subject === null) {
      answeredFor.current = null;
      setMembership('signed-out');
      return;
    }
    // Someone else signed in — the previous answer is about the wrong person.
    if (answeredFor.current !== subject) setMembership('unknown');

    let cancelled = false;
    void (async () => {
      try {
        const token = await getTokenRef.current();
        if (!token) {
          if (!cancelled) setMembership('signed-out');
          return;
        }
        await accountApi.me(token);
        if (cancelled) return;
        answeredFor.current = subject;
        setMembership('member');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof NotSignedInError) {
          // The API refused the token itself. It decides, whatever our clock
          // says about expiry, so this is signed out — keeping dead tokens
          // would leave "Sign out" in the nav and fail again on every reload.
          endSession();
          return;
        }
        answeredFor.current = subject;
        // 403 is the expected answer for someone who hasn't redeemed an
        // invite — information, not a failure. Anything else means we could
        // not tell, which must not read as "you are not welcome".
        setMembership(error instanceof NotInvitedError ? 'not-a-member' : 'unavailable');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subject, endSession]);

  const confirmMember = useCallback(() => {
    if (subject === undefined || subject === null) return;
    answeredFor.current = subject;
    setMembership('member');
  }, [subject]);

  const value = useMemo<AuthState>(
    () => ({
      user: stored === undefined ? undefined : stored ? toUser(stored.idToken) : null,
      signIn,
      signOut,
      getToken,
      onSignedIn,
      membership,
      confirmMember,
    }),
    [stored, signIn, signOut, getToken, onSignedIn, membership, confirmMember],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
