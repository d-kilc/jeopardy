import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
        onOverride={() => {}}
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
        onOverride={() => {}}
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

describe('close enough', () => {
  afterEach(() => vi.unstubAllGlobals());

  function makeResult(overrides: Partial<ClueResult> = {}): ClueResult {
    return {
      clue,
      category: 'HISTORY',
      guess: 'Sam Clemens',
      correct: false,
      similarity: 62,
      correctResponse: 'Mark Twain',
      stake: 200,
      delta: -200,
      ...overrides,
    };
  }

  function renderWith(result: ClueResult, onOverride = vi.fn()) {
    render(
      <ClueModal
        clue={clue}
        category="HISTORY"
        headline="HISTORY — $200"
        stake={200}
        passCostsStake={false}
        result={result}
        onResolve={() => {}}
        onOverride={onOverride}
        onClose={() => {}}
      />,
    );
    return onOverride;
  }

  it('offers the override on a wrong answer', async () => {
    const onOverride = renderWith(makeResult());
    await userEvent.click(screen.getByRole('button', { name: /close enough/i }));
    expect(onOverride).toHaveBeenCalledTimes(1);
  });

  it('does not offer it on a pass — there was no answer to judge', () => {
    renderWith(makeResult({ guess: null, delta: 0 }));
    expect(screen.queryByRole('button', { name: /close enough/i })).not.toBeInTheDocument();
  });

  it('does not offer it on an answer the matcher already accepted', () => {
    renderWith(makeResult({ correct: true, delta: 200 }));
    expect(screen.queryByRole('button', { name: /close enough/i })).not.toBeInTheDocument();
  });

  it('says an overruled answer was counted, not that the matcher agreed', () => {
    // Flattering the stats would defeat the point of recording them.
    renderWith(makeResult({ correct: true, overridden: true, delta: 200 }));
    expect(screen.getByText(/counted as correct/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Correct!/)).not.toBeInTheDocument();
  });
});
