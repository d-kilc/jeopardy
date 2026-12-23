// Redeeming an invite — this is registration (ADR 0005). Signing in with
// Google proves who you are; the invite is what makes you a member.

import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useAuth } from '@/auth/AuthProvider';
import { AccountsUnavailableError, accountApi } from '@/api';
import Pending from '@/components/Pending';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function Join() {
  const { user, signIn, signOut, getToken, membership: status, confirmMember } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // An invite link can carry the code, so the common path is one click.
  const [code, setCode] = useState(params.get('code') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already a member? Nothing to do here.
  useEffect(() => {
    if (status === 'member') void navigate('/stats', { replace: true });
  }, [status, navigate]);

  // Hold the page until we know which of the two branches applies: who they
  // are, and — once signed in — whether they already have an account. A member
  // is on their way to /stats, so the form would only ever flash at them.
  const resolving = user === undefined || status === 'unknown' || status === 'member';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const token = await getToken();
      if (!token) {
        await signIn();
        return;
      }
      await accountApi.join(token, code.trim());
      // The server just created the account, so this is the answer, not a
      // guess. Re-asking would leave a stale 'not-a-member' in place while the
      // request flew, and the guard would bounce them straight back here.
      confirmMember();
      void navigate('/stats', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof AccountsUnavailableError
          ? 'Accounts are not available right now. Please try again later.'
          : // "Already used" is the case worth naming: a member retrying their
            // own code from another Google account gets a true answer that
            // explains nothing unless it points at the account.
            'That invite code is not valid. Check it and try again — or, if you have already used it, you joined with a different Google account.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md py-10">
      <h2 className="text-2xl font-black tracking-wide text-gold uppercase">Join</h2>
      <p className="mt-3 text-muted-foreground">
        Jeopardy! is invite-only. Sign in with Google, then enter your invite code to keep your game
        history across devices.
      </p>

      {resolving ? (
        // Neither branch is honest yet. Showing the code form here is what made
        // a signed-in member see "enter your invite code" for a beat before the
        // redirect landed — `undefined` is "we have not looked", not "signed in".
        <Pending className="mt-6 text-muted-foreground">Checking your invite…</Pending>
      ) : user !== null && status === 'unavailable' ? (
        // We could not tell whether they are a member. Asking for a code here
        // turns every outage into "your account is gone" — and invites a
        // member to burn a second invite on an account they already have.
        <p className="mt-6 text-muted-foreground" role="status">
          Accounts are unavailable right now, so we could not check your invite. Please try again
          shortly.
        </p>
      ) : user === null ? (
        <Button className="mt-6" onClick={() => void signIn()}>
          Sign in with Google
        </Button>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
          {/* Membership belongs to a Google identity, and people have several.
              Without naming the one in use, a member signed in with the wrong
              account sees a demand for a code they already spent, and no way
              to tell why. */}
          <div className="rounded-md border border-border p-3 text-sm" role="note">
            <p>
              You are signed in as{' '}
              <strong className="break-all">{user.email ?? 'an account with no email'}</strong>,
              which has not joined yet.
            </p>
            <p className="mt-2 text-muted-foreground">
              Already a member? You joined with a different Google account.
            </p>
            {/* signOut, not a local clear: it ends the Cognito session too, so
                the next sign-in goes back to Google instead of silently
                reusing this identity. */}
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={signOut}>
              Use a different Google account
            </Button>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="invite-code">
              Invite code
            </label>
            <Input
              id="invite-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
              required
            />
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || !code.trim()}>
            {busy ? 'Checking…' : 'Redeem invite'}
          </Button>
        </form>
      )}
    </main>
  );
}
