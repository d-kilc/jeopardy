import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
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

/** A token the app can read for display; the API is what verifies tokens. */
function signIn() {
  const payload = btoa(
    JSON.stringify({ sub: 'google_1', email: 'player@example.com', name: 'A Player', exp: 1 }),
  );
  localStorage.setItem(
    'jeopardy.auth.tokens.v1',
    JSON.stringify({
      idToken: `header.${payload}.signature`,
      refreshToken: 'r',
      expiresAt: Date.now() + 3_600_000,
    }),
  );
}

/**
 * Wraps a fetch stub so the membership check passes. The route guard calls
 * /api/me (ADR 0007), which is orthogonal to what these tests are asserting —
 * without this every protected route would render "accounts unavailable".
 */
function asMember(impl: (url: string, init?: RequestInit) => unknown) {
  return vi.fn((url: string, init?: RequestInit) => {
    if (String(url).includes('/api/me')) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
    }
    return impl(url, init);
  });
}

describe('routes', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    // The app is private (ADR 0007); these suites test the app behind the gate.
    signIn();
    vi.stubGlobal(
      'fetch',
      asMember(() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) })),
    );
  });

  it('renders the landing page with a Play CTA', async () => {
    renderAt('/');
    // The membership check resolves asynchronously, so the first query waits.
    const cta = within(await screen.findByRole('main')).getByRole('link', { name: /^play$/i });
    expect(cta).toHaveAttribute('href', '/play');
    expect(screen.getByText(/540,000 clues/i)).toBeInTheDocument();
    expect(screen.getByText(/non-commercial/i)).toBeInTheDocument();
  });

  it('navigates from landing to the game', async () => {
    vi.stubGlobal(
      'fetch',
      asMember(() => Promise.reject(new Error('down'))),
    );
    const user = userEvent.setup();
    renderAt('/');
    await user.click(
      within(await screen.findByRole('main')).getByRole('link', { name: /^play$/i }),
    );
    expect(await screen.findByText(/couldn’t load the game/i)).toBeInTheDocument();
  });

  it('shows the stats empty state with no games', async () => {
    vi.stubGlobal(
      'fetch',
      asMember(() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) })),
    );
    renderAt('/stats');
    expect(await screen.findByText(/no games on the books/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /play your first game/i })).toHaveAttribute(
      'href',
      '/play',
    );
  });

  it('lists seasons and episodes with played marking', async () => {
    // History is server-backed now (ADR 0004), so the played marking comes
    // from /api/games rather than localStorage.
    const playedGame = {
      id: 1,
      played_at: '2026-01-01T00:00:00Z',
      mode: 'episode',
      episode_date: '2003-09-08',
      score: 1200,
      coryat: 1000,
      right: 3,
      wrong: 1,
      passed: 0,
      categories: {},
    };
    vi.stubGlobal(
      'fetch',
      asMember((url: string) => {
        if (String(url).includes('/api/games')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([playedGame]) });
        }
        const body = String(url).includes('/api/seasons')
          ? [
              {
                season: 20,
                episodes: 2,
                first_aired: '2003-09-08',
                last_aired: '2004-07-23',
              },
            ]
          : [
              { air_date: '2003-09-08', clue_count: 53, categories: 6, complete: false },
              { air_date: '2003-09-09', clue_count: 61, categories: 6, complete: true },
            ];
        return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
      }),
    );
    const user = userEvent.setup();
    renderAt('/episodes');
    await user.click(await screen.findByRole('button', { name: 'S20' }));
    expect(await screen.findByText('2003-09-08')).toBeInTheDocument();
    expect(screen.getByText(/played · \$1,200/i)).toBeInTheDocument();
    expect(screen.getByText('partial')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /replay/i })).toHaveAttribute(
      'href',
      '/play?date=2003-09-08',
    );
    const playLinks = screen.getAllByRole('link', { name: /^play$/i });
    expect(playLinks.map((l) => l.getAttribute('href'))).toContain('/play?date=2003-09-09');
  });

  it('resets stats from settings behind a confirm', async () => {
    localStorage.setItem('jeopardy.stats.v1', '[{"score":1}]');
    // History is server-side (ADR 0004), so the reset clears the account too.
    const fetchMock = asMember(() =>
      Promise.resolve({ ok: true, status: 204, json: async () => null }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderAt('/settings');
    await user.click(await screen.findByRole('button', { name: /reset stats…/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete everything/i }));

    expect(await screen.findByText(/stats cleared/i)).toBeInTheDocument();
    expect(localStorage.getItem('jeopardy.stats.v1')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/games',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('does not claim success when the account reset fails', async () => {
    // Reporting "cleared" while the server still holds the history would be a
    // lie about a destructive action.
    localStorage.setItem('jeopardy.stats.v1', '[{"score":1}]');
    vi.stubGlobal(
      'fetch',
      asMember(() => Promise.resolve({ ok: false, status: 500 })),
    );
    const user = userEvent.setup();
    renderAt('/settings');
    await user.click(await screen.findByRole('button', { name: /reset stats…/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete everything/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/nothing was deleted/i);
    expect(screen.queryByText(/stats cleared/i)).not.toBeInTheDocument();
  });

  it('shows a themed 404 for unknown paths', async () => {
    renderAt('/nope');
    expect(screen.getByText(/\$404/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to the board/i })).toHaveAttribute('href', '/');
    // 404 is not behind the member gate, so it renders before the membership
    // check settles. Let that land inside the test rather than after teardown.
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/me'), expect.anything()),
    );
  });

  describe('settings page', () => {
    it('shows defaults with future options disabled', async () => {
      renderAt('/settings');
      expect(await screen.findByRole('radio', { name: /single player/i })).toBeChecked();
      expect(screen.getByRole('radio', { name: /typing/i })).toBeChecked();
      expect(screen.getByRole('radio', { name: /versus ai opponents/i })).toBeDisabled();
      expect(screen.getByRole('radio', { name: /voice/i })).toBeDisabled();
      expect(screen.getByRole('radio', { name: /modern/i })).toBeChecked();
      expect(screen.getByRole('radio', { name: /classic/i })).toBeEnabled();
    });

    it('falls back to defaults on corrupt stored settings', async () => {
      localStorage.setItem('jeopardy.settings', '{not json');
      renderAt('/settings');
      expect(await screen.findByRole('radio', { name: /single player/i })).toBeChecked();
    });
  });
});
