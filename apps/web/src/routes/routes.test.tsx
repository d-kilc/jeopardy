import { render, screen, within } from '@testing-library/react';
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

describe('routes', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    // The app is private (ADR 0007); these suites test the app behind the gate.
    signIn();
  });

  it('renders the landing page with a Play CTA', async () => {
    renderAt('/');
    const cta = within(screen.getByRole('main')).getByRole('link', { name: /^play$/i });
    expect(cta).toHaveAttribute('href', '/play');
    expect(screen.getByText(/540,000 clues/i)).toBeInTheDocument();
    expect(screen.getByText(/non-commercial/i)).toBeInTheDocument();
  });

  it('navigates from landing to the game', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    const user = userEvent.setup();
    renderAt('/');
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: /^play$/i }));
    expect(await screen.findByText(/couldn’t load the game/i)).toBeInTheDocument();
  });

  it('shows the stats empty state with no games', () => {
    renderAt('/stats');
    expect(screen.getByText(/no games on the books/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /play your first game/i })).toHaveAttribute(
      'href',
      '/play',
    );
  });

  it('lists seasons and episodes with played marking', async () => {
    localStorage.setItem(
      'jeopardy.stats.v1',
      JSON.stringify([
        {
          playedAt: '2026-01-01T00:00:00Z',
          mode: 'episode',
          episodeDate: '2003-09-08',
          score: 1200,
          coryat: 1000,
          right: 3,
          wrong: 1,
          passed: 0,
          categories: {},
        },
      ]),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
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
    const user = userEvent.setup();
    renderAt('/settings');
    await user.click(screen.getByRole('button', { name: /reset stats…/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete everything/i }));
    expect(localStorage.getItem('jeopardy.stats.v1')).toBeNull();
    expect(screen.getByText(/stats cleared/i)).toBeInTheDocument();
  });

  it('shows a themed 404 for unknown paths', () => {
    renderAt('/nope');
    expect(screen.getByText(/\$404/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to the board/i })).toHaveAttribute('href', '/');
  });

  describe('settings page', () => {
    it('shows defaults with future options disabled', () => {
      renderAt('/settings');
      expect(screen.getByRole('radio', { name: /single player/i })).toBeChecked();
      expect(screen.getByRole('radio', { name: /typing/i })).toBeChecked();
      expect(screen.getByRole('radio', { name: /versus ai opponents/i })).toBeDisabled();
      expect(screen.getByRole('radio', { name: /voice/i })).toBeDisabled();
      expect(screen.getByRole('radio', { name: /modern/i })).toBeChecked();
      expect(screen.getByRole('radio', { name: /classic/i })).toBeEnabled();
    });

    it('falls back to defaults on corrupt stored settings', () => {
      localStorage.setItem('jeopardy.settings', '{not json');
      renderAt('/settings');
      expect(screen.getByRole('radio', { name: /single player/i })).toBeChecked();
    });
  });
});
