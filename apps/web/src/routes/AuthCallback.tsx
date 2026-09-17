// Where Cognito sends the browser back after Google sign-in.

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useAuth } from '@/auth/AuthProvider';
import { takeHandshake } from '@/auth/pkce';
import { exchangeCode } from '@/auth/tokens';

export default function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { onSignedIn } = useAuth();
  const [error, setError] = useState<string | null>(null);
  // StrictMode double-invokes effects in dev; an authorization code is
  // single-use, so a second exchange would fail and show a spurious error.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const code = params.get('code');
    const returnedState = params.get('state');
    const { verifier, state, returnTo } = takeHandshake();

    if (params.get('error')) {
      setError('Sign-in was cancelled or refused.');
      return;
    }
    if (!code || !verifier) {
      setError('That sign-in link is incomplete. Please try again.');
      return;
    }
    // The state check is what stops a code injected by someone else from
    // being exchanged in this browser.
    if (!returnedState || returnedState !== state) {
      setError('Sign-in could not be verified. Please try again.');
      return;
    }

    exchangeCode(code, verifier)
      .then((tokens) => {
        onSignedIn(tokens);
        void navigate(returnTo ?? '/', { replace: true });
      })
      .catch(() => setError('Could not complete sign-in. Please try again.'));
  }, [params, navigate, onSignedIn]);

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      {error ? (
        <>
          <h1 className="text-2xl font-bold">Sign-in failed</h1>
          <p className="mt-3 text-muted-foreground">{error}</p>
        </>
      ) : (
        <p className="text-muted-foreground" role="status">
          Signing you in…
        </p>
      )}
    </main>
  );
}
