import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Clue } from '@/api';
import type { ClueResult } from '@/game/types';
import ClueModal from './ClueModal';

const clue: Clue = {
  id: 1,
  round: 1,
  value: 200,
  category: 'HISTORY',
  comments: null,
  clue_text: 'a clue',
  air_date: null,
  daily_double: false,
};

function mockCheck() {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ correct: false, score: 0, correct_response: 'x' }),
    }),
  );
}

describe('ClueModal timer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockCheck();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function renderModal(timerSeconds: number, onResolve: (r: ClueResult) => void) {
    render(
      <ClueModal
        clue={clue}
        category="HISTORY"
        headline="HISTORY — $200"
        stake={200}
        passCostsStake={false}
        result={undefined}
        timerSeconds={timerSeconds}
        onResolve={onResolve}
        onClose={() => {}}
      />,
    );
  }

  it('counts down and auto-passes at zero', async () => {
    const onResolve = vi.fn();
    renderModal(10, onResolve);
    expect(screen.getByText('10s')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(screen.getByText('6s')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(onResolve).toHaveBeenCalledTimes(1);
    const result = onResolve.mock.calls[0][0] as ClueResult;
    expect(result.guess).toBeNull();
    expect(result.delta).toBe(0); // normal clue: timeout = pass
  });

  it('timeout on a wagered clue loses the stake', async () => {
    const onResolve = vi.fn();
    render(
      <ClueModal
        clue={clue}
        category="HISTORY"
        headline="Daily Double"
        stake={500}
        passCostsStake
        result={undefined}
        timerSeconds={10}
        onResolve={onResolve}
        onClose={() => {}}
      />,
    );
    await act(() => vi.advanceTimersByTimeAsync(11000));
    const result = onResolve.mock.calls[0][0] as ClueResult;
    expect(result.delta).toBe(-500);
  });

  it('renders no timer when disabled', () => {
    renderModal(0, vi.fn());
    expect(screen.queryByText(/\ds$/)).not.toBeInTheDocument();
  });
});
