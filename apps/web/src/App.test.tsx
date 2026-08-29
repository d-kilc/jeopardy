import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

function mockHealth(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(body),
    }),
  );
}

describe('App', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the title', () => {
    mockHealth({ status: 'ok', clue_count: null });
    render(<App />);
    expect(screen.getByRole('heading', { name: /jeopardy/i })).toBeInTheDocument();
  });

  it('shows the clue count when the database is loaded', async () => {
    mockHealth({ status: 'ok', clue_count: 12345 });
    render(<App />);
    expect(await screen.findByText(/12,345 clues loaded/i)).toBeInTheDocument();
  });

  it('prompts for ingestion when no database exists', async () => {
    mockHealth({ status: 'ok', clue_count: null });
    render(<App />);
    expect(await screen.findByText(/no clue database yet/i)).toBeInTheDocument();
  });
});
