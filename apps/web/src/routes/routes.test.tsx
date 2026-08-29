import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import App from '../App';
import { SettingsProvider } from '../settings';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </MemoryRouter>,
  );
}

describe('routes', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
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
