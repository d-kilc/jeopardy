import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import App from '../App';
import { AuthProvider } from '../auth/AuthProvider';
import { SettingsProvider } from '../settings';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <SettingsProvider>
          <App />
        </SettingsProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

/** A token the app can read for display; never verified client-side. */
function fakeIdToken(email = 'player@example.com') {
  const payload = btoa(JSON.stringify({ sub: 'google_1', email, name: 'A Player', exp: 1 }));
  return `header.${payload}.signature`;
}

function signedIn() {
  localStorage.setItem(
    'jeopardy.auth.tokens.v1',
    JSON.stringify({
      idToken: fakeIdToken(),
      refreshToken: 'r',
      expiresAt: Date.now() + 3_600_000,
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the account nav', () => {
  it('offers sign-in when signed out', async () => {
    renderAt('/');
    expect(await screen.findByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/join');
  });

  it('offers sign-out when signed in', async () => {
    signedIn();
    renderAt('/');
    expect(await screen.findByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });
});

describe('the sign-in callback', () => {
  it('refuses a code whose state does not match the one we stored', async () => {
    // The CSRF guard: without it, a code injected by someone else would be
    // exchanged in this browser and sign the victim into the attacker's
    // account.
    sessionStorage.setItem('jeopardy.auth.verifier', 'our-verifier');
    sessionStorage.setItem('jeopardy.auth.state', 'our-state');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    renderAt('/auth/callback?code=abc&state=someone-elses-state');

    expect(await screen.findByText(/could not be verified/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses a callback with no stored handshake', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderAt('/auth/callback?code=abc&state=whatever');
    expect(await screen.findByText(/incomplete/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns an invitee to the link they arrived on, code intact', async () => {
    // The bug this covers: sign-in is a full-page trip to Cognito, so an
    // invite link's ?code= was dropped and the new member landed on an empty
    // form — the one case the prefill was written for.
    sessionStorage.setItem('jeopardy.auth.verifier', 'our-verifier');
    sessionStorage.setItem('jeopardy.auth.state', 'our-state');
    sessionStorage.setItem('jeopardy.auth.returnTo', '/join?code=WELCOME');
    const payload = btoa(
      JSON.stringify({ sub: 'google_1', email: 'new@example.com', name: 'New', exp: 1 }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url).includes('/oauth2/token')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              id_token: `header.${payload}.sig`,
              refresh_token: 'r',
              expires_in: 3600,
            }),
          });
        }
        // Signed in, but no invite redeemed yet.
        return Promise.resolve({ ok: false, status: 403, json: async () => ({}) });
      }),
    );

    renderAt('/auth/callback?code=abc&state=our-state');

    expect(await screen.findByLabelText(/invite code/i)).toHaveValue('WELCOME');
  });

  it('remembers where the invitee was before leaving for Cognito', async () => {
    // The other half of the fix, and the half that was actually missing: the
    // callback can only return somewhere if sign-in wrote it down first. A test
    // that seeds sessionStorage by hand would pass with this link broken.
    const assign = vi.fn();
    vi.stubGlobal('location', {
      origin: 'http://localhost:5173',
      pathname: '/join',
      search: '?code=WELCOME',
      assign,
    });
    renderAt('/join?code=WELCOME');

    await userEvent.click(await screen.findByRole('button', { name: /sign in with google/i }));

    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(sessionStorage.getItem('jeopardy.auth.returnTo')).toBe('/join?code=WELCOME');
  });

  it('reports a refused sign-in', async () => {
    renderAt('/auth/callback?error=access_denied');
    expect(await screen.findByText(/cancelled or refused/i)).toBeInTheDocument();
  });
});

describe('joining', () => {
  it('asks a signed-out visitor to sign in first', async () => {
    renderAt('/join');
    expect(await screen.findByRole('button', { name: /sign in with google/i })).toBeInTheDocument();
  });

  it('explains that an invalid code was refused', async () => {
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }),
    );
    renderAt('/join');

    const field = await screen.findByLabelText(/invite code/i);
    await userEvent.type(field, 'WRONG');
    await userEvent.click(screen.getByRole('button', { name: /redeem invite/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not valid/i);
  });

  it('lets a freshly redeemed member straight into the app', async () => {
    // The guard and this page read the same membership state, so redeeming has
    // to re-check it — a stale 'not a member' would bounce them back here.
    signedIn();
    let redeemed = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const path = String(url);
        if (path.includes('/api/account')) {
          redeemed = true;
          return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
        }
        if (path.includes('/api/me') && !redeemed) {
          return Promise.resolve({ ok: false, status: 403, json: async () => ({}) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }),
    );
    renderAt('/join');

    await userEvent.type(await screen.findByLabelText(/invite code/i), 'WELCOME');
    await userEvent.click(screen.getByRole('button', { name: /redeem invite/i }));

    // No bounce on the way: the guard must not send them back to /join while a
    // stale "not a member" is still on the books.
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
  });

  it('does not bounce back to /join while a re-check is still in flight', async () => {
    // The join response is the answer — the server just created the account.
    // Asking again and leaving the stale "not a member" in place means the
    // guard turns them around mid-redirect. Instant mocks hide this, so the
    // re-check here hangs the way a real network call would.
    signedIn();
    let redeemed = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const path = String(url);
        if (path.includes('/api/account')) {
          redeemed = true;
          return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
        }
        if (path.includes('/api/me')) {
          if (!redeemed) return Promise.resolve({ ok: false, status: 403, json: async () => ({}) });
          return new Promise(() => {}); // in flight, and staying that way
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }),
    );
    renderAt('/join');

    await userEvent.type(await screen.findByLabelText(/invite code/i), 'WELCOME');
    await userEvent.click(screen.getByRole('button', { name: /redeem invite/i }));

    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
  });

  it('never flashes the code form at someone who already has an account', async () => {
    // `user === undefined` means "we have not looked yet", not "signed in".
    // Treating it as signed-in is what put "enter your invite code" in front of
    // members for a beat before the redirect to /stats landed.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }),
    );
    renderAt('/join');

    // Synchronous: effects have flushed, but /api/me has not answered yet.
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
  });

  it('names the Google account a signed-in non-member is using', async () => {
    // Membership belongs to a Google identity, and people have more than one.
    // A member who signs in with the wrong one is, to the API, a stranger — and
    // a bare code form told them nothing about why. This happened in
    // production: the account existed, under the owner's other address.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }),
    );
    renderAt('/join');

    await screen.findByLabelText(/invite code/i);
    expect(screen.getByText('player@example.com')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/joined with a different google account/i);
  });

  it('lets a non-member switch to a different Google account', async () => {
    signedIn();
    const assign = vi.fn();
    vi.stubGlobal('location', {
      origin: 'http://localhost:5173',
      pathname: '/join',
      search: '',
      assign,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }),
    );
    renderAt('/join');

    await userEvent.click(
      await screen.findByRole('button', { name: /use a different google account/i }),
    );

    // Through Cognito's logout, not just a local clear: the hosted UI's own
    // session would otherwise sign the same identity straight back in.
    expect(assign).toHaveBeenCalledWith(expect.stringContaining('/logout?'));
    expect(localStorage.getItem('jeopardy.auth.tokens.v1')).toBeNull();
  });

  it('points at the wrong-account explanation when a code is refused', async () => {
    // A member retrying their own, already-redeemed code from the wrong Google
    // account gets "not valid" — true, and useless without the reason.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }),
    );
    renderAt('/join');

    await userEvent.type(await screen.findByLabelText(/invite code/i), 'USED');
    await userEvent.click(screen.getByRole('button', { name: /redeem invite/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already used/i);
  });

  it('does not ask for an invite code when it could not tell who is a member', async () => {
    // What production actually served for a 403 from /api/me: CloudFront
    // swapped it for the app shell — HTML, status 200 — which is not an answer
    // about membership at all. The page asked for an invite code anyway, so
    // an outage (and, here, a poisoned cache) looked like a lost account.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError("Unexpected token '<'");
        },
      }),
    );
    renderAt('/join');

    expect(await screen.findByText(/accounts are unavailable/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
  });

  it('never lets the browser answer an API request from its cache', async () => {
    // Every API answer depends on who is asking, and the URL does not say who.
    // A cached /api/me replayed "not a member" to the account's real owner for
    // days, without a single request reaching the server.
    signedIn();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);
    renderAt('/stats');

    await screen.findByText(/no games on the books/i);
    const apiCalls = fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/'));
    expect(apiCalls.length).toBeGreaterThan(1);
    for (const [url, init] of apiCalls) {
      expect(init, `fetch(${String(url)})`).toMatchObject({ cache: 'no-store' });
    }
  });

  it('prefills a code carried by an invite link', async () => {
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }),
    );
    renderAt('/join?code=WELCOME');
    await waitFor(async () =>
      expect(await screen.findByLabelText(/invite code/i)).toHaveValue('WELCOME'),
    );
  });
});

describe('coming back after a while', () => {
  // The nav says who you are and the page says what to do about it. When they
  // disagree — "Sign out" above a demand for an invite code — neither can be
  // believed. These cover the ways a returning visitor's session can be over.

  function expectSignedOut() {
    expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
    expect(localStorage.getItem('jeopardy.auth.tokens.v1')).toBeNull();
  }

  it.each(['/', '/join'])('asks for a sign-in at %s when the session has expired', async (path) => {
    // Cognito's refresh token lasts 30 days; after that the refresh is refused.
    localStorage.setItem(
      'jeopardy.auth.tokens.v1',
      JSON.stringify({ idToken: fakeIdToken(), refreshToken: 'r', expiresAt: Date.now() - 1_000 }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) }),
    );
    renderAt(path);

    expect(await screen.findByRole('button', { name: /sign in with google/i })).toBeInTheDocument();
    expectSignedOut();
  });

  it.each(['/', '/join'])(
    'asks for a sign-in at %s when the API rejects the token',
    async (path) => {
      // Unexpired by our clock and refused by the server: the server wins. This
      // used to read as an outage, with "Sign out" still in the nav and dead
      // tokens kept, so reloading could never get past it.
      signedIn();
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }),
      );
      renderAt(path);

      expect(
        await screen.findByRole('button', { name: /sign in with google/i }),
      ).toBeInTheDocument();
      expectSignedOut();
    },
  );

  it('keeps the session through an outage, and does not mistake it for a lost invite', async () => {
    // A 5xx says nothing about who they are. The dropped database connection
    // behind this bug answered exactly this on the first request of a visit.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    );
    renderAt('/join');

    expect(await screen.findByText(/accounts are unavailable/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();
    expect(localStorage.getItem('jeopardy.auth.tokens.v1')).not.toBeNull();
  });
});

describe('the private-app gate', () => {
  // The app is invite-only (ADR 0007): invite-gated registration would be
  // pointless if the game were playable without signing in. This is
  // convenience, not security — the API is what actually refuses.
  it.each(['/', '/play', '/episodes', '/stats', '/settings'])(
    'sends a signed-out visitor from %s to sign in',
    async (path) => {
      renderAt(path);
      expect(
        await screen.findByRole('button', { name: /sign in with google/i }),
      ).toBeInTheDocument();
    },
  );

  it('lets a signed-in member through', async () => {
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }),
    );
    renderAt('/stats');
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
  });

  // Signed in is not the same as invited: a Google token is free to anyone,
  // and only a redeemed invite creates an account. Waving a non-member through
  // would drop them into an app where every request 403s.
  it.each(['/', '/play', '/episodes', '/stats', '/settings'])(
    'sends a signed-in visitor without an invite from %s to redeem one',
    async (path) => {
      signedIn();
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }),
      );
      renderAt(path);
      expect(await screen.findByLabelText(/invite code/i)).toBeInTheDocument();
    },
  );

  it('says accounts are unavailable rather than demanding another invite', async () => {
    // A 503 means we could not tell whether they are a member. Sending them to
    // /join would blame the visitor for our outage.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }),
    );
    renderAt('/stats');
    expect(await screen.findByRole('status')).toHaveTextContent(/unavailable right now/i);
  });

  it('does not re-check membership when the token refreshes', async () => {
    // Refreshing swaps the token but not the person, so the answer still
    // stands. Re-checking would send the guard back to "unknown" — blanking
    // the page roughly hourly, mid-game included. The call count is the
    // deterministic proxy for that: one check per person, not per token.
    const payload = btoa(
      JSON.stringify({ sub: 'google_1', email: 'player@example.com', name: 'A Player', exp: 1 }),
    );
    localStorage.setItem(
      'jeopardy.auth.tokens.v1',
      JSON.stringify({
        idToken: `header.${payload}.signature`,
        refreshToken: 'r',
        expiresAt: Date.now() - 1_000, // expired: the next request must refresh
      }),
    );
    const fetchMock = vi.fn((url: string) => {
      if (String(url).includes('/oauth2/token')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id_token: `header.${payload}.refreshed`, expires_in: 3600 }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/stats');
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/oauth2/token'))).toBe(
        true,
      ),
    );

    const meCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/me'));
    expect(meCalls).toHaveLength(1);
  });

  it('says what it is doing when the membership check is slow', async () => {
    // A cold API start should read as "working on it", not as a blank page.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url).includes('/api/me')) return new Promise(() => {}); // never answers
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }),
    );
    renderAt('/stats');
    expect(await screen.findByText(/checking your account/i)).toBeInTheDocument();
  });

  it('stays quiet while the membership check is quick', async () => {
    // The usual case answers in well under the delay. Announcing it would
    // trade the blank frame for a flashed one.
    signedIn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }),
    );
    renderAt('/stats');
    expect(screen.queryByText(/checking your account/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
    expect(screen.queryByText(/checking your account/i)).not.toBeInTheDocument();
  });

  it('keeps the join page reachable while signed out', async () => {
    renderAt('/join');
    expect(await screen.findByRole('button', { name: /sign in with google/i })).toBeInTheDocument();
  });
});
