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

  it('keeps the join page reachable while signed out', async () => {
    renderAt('/join');
    expect(await screen.findByRole('button', { name: /sign in with google/i })).toBeInTheDocument();
  });
});
