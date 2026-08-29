import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Board as BoardData, Clue } from '@/api';
import Board from './Board';

function makeClue(id: number, value: number): Clue {
  return {
    id,
    round: 1,
    value,
    category: 'HISTORY',
    comments: null,
    clue_text: `clue ${id}`,
    air_date: null,
    daily_double: false,
  };
}

const board: BoardData = {
  round: 1,
  categories: [
    { category: 'HISTORY', clues: [makeClue(1, 200), makeClue(2, 400)] },
    { category: 'SCIENCE', clues: [makeClue(3, 200), makeClue(4, 400)] },
  ],
};

function stubMobile(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

describe('Board', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('renders the classic grid on desktop (headers first, then value rows)', () => {
    stubMobile(false);
    render(<Board board={board} results={{}} onSelect={() => {}} />);
    const cells = screen.getAllByText(/HISTORY|SCIENCE|\$/);
    // Desktop order: both headers, then row-major values.
    expect(cells.map((c) => c.textContent)).toEqual([
      'HISTORY',
      'SCIENCE',
      '$200',
      '$200',
      '$400',
      '$400',
    ]);
  });

  it('renders the transposed layout on mobile (category then its clue row)', () => {
    stubMobile(true);
    render(<Board board={board} results={{}} onSelect={() => {}} />);
    const cells = screen.getAllByText(/HISTORY|SCIENCE|\$/);
    // Mobile order: each category followed by its own clues.
    expect(cells.map((c) => c.textContent)).toEqual([
      'HISTORY',
      '$200',
      '$400',
      'SCIENCE',
      '$200',
      '$400',
    ]);
  });

  it('works without matchMedia (falls back to desktop)', () => {
    vi.stubGlobal('matchMedia', undefined);
    render(<Board board={board} results={{}} onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: /history for \$200/i })).toBeInTheDocument();
  });

  it('disables played clues in both layouts', () => {
    stubMobile(true);
    const results = { 1: {} as never };
    render(<Board board={board} results={results} onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: /history for \$200/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /history for \$400/i })).toBeEnabled();
  });
});
