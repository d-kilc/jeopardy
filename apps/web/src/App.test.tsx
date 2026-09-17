import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import App from './App';
import type { Clue } from './api';
import { AuthProvider } from './auth/AuthProvider';
import { SettingsProvider } from './settings';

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

function makeClue(id: number, round: number, value: number, dailyDouble = false): Clue {
  return {
    id,
    round,
    value,
    category: round === 1 ? 'PRESIDENTS' : 'SCIENCE',
    comments: null,
    clue_text: `clue number ${id}`,
    air_date: null,
    daily_double: dailyDouble,
  };
}

const round1 = {
  round: 1,
  categories: [{ category: 'PRESIDENTS', clues: [makeClue(1, 1, 200)] }],
};
const round2 = {
  round: 2,
  categories: [{ category: 'SCIENCE', clues: [makeClue(2, 2, 400)] }],
};
const finalClue = { id: 99, category: 'WORLD RIVERS', comments: null, clue_text: 'final clue' };

type CheckResponse = { correct: boolean; score: number; correct_response: string };

/** Mock the API: boards by round, the final clue, and a queue of check-answer responses. */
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

function mockApi(checks: CheckResponse[], boards = { 1: round1, 2: round2 }) {
  const queue = [...checks];
  vi.stubGlobal(
    'fetch',
    asMember((url: string) => {
      const path = String(url);
      let body: unknown;
      if (path.includes('/api/board')) {
        body = path.includes('round=2') ? boards[2] : boards[1];
      } else if (path.includes('/api/final')) {
        body = finalClue;
      } else {
        body = queue.shift() ?? { correct: false, score: 0, correct_response: '?' };
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    }),
  );
}

async function answerClue(user: ReturnType<typeof userEvent.setup>, guess: string) {
  await user.type(screen.getByLabelText(/your answer/i), guess);
  await user.click(screen.getByRole('button', { name: /^answer$/i }));
  await user.click(await screen.findByRole('button', { name: /continue/i }));
}

describe('App', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    // The app is private (ADR 0007); this suite tests the game behind the gate.
    signIn();
  });

  it('renders the round 1 board', async () => {
    mockApi([]);
    renderAt('/play');
    expect(await screen.findByText('PRESIDENTS')).toBeInTheDocument();
    expect(screen.getByText(/round 1/i)).toBeInTheDocument();
  });

  it('requests the board with a seed and the era setting', async () => {
    mockApi([]);
    renderAt('/play');
    await screen.findByText('PRESIDENTS');
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const boardCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/board'));
    expect(String(boardCall?.[0])).toMatch(/era=modern/);
    expect(String(boardCall?.[0])).toMatch(/seed=[a-z0-9]+/);
  });

  it('advances rounds and skips final on a non-positive score', async () => {
    mockApi([
      { correct: true, score: 95, correct_response: 'Abraham Lincoln' },
      { correct: false, score: 10, correct_response: 'Newton' },
    ]);
    const user = userEvent.setup();
    renderAt('/play');

    // Round 1: answer the only clue correctly (+$200); board exhausts into round 2.
    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    await answerClue(user, 'lincoln');
    expect(await screen.findByText('SCIENCE')).toBeInTheDocument();
    expect(screen.getByText(/double jeopardy/i)).toBeInTheDocument();

    // Round 2: miss the only clue (−$400) → score −$200 → final is skipped.
    await user.click(screen.getByRole('button', { name: /science for \$400/i }));
    await answerClue(user, 'einstein');
    expect(await screen.findByText(/final score: -\$200/i)).toBeInTheDocument();
    expect(screen.getByText(/final jeopardy! was skipped/i)).toBeInTheDocument();
  });

  it('counts a wrong answer as correct when the player says close enough', async () => {
    // The whole point of the button: the matcher misses a legitimate answer,
    // and overruling it has to swing the score and carry into the summary.
    mockApi([
      { correct: false, score: 61, correct_response: 'Abraham Lincoln' },
      { correct: false, score: 10, correct_response: 'Newton' },
    ]);
    const user = userEvent.setup();
    renderAt('/play');

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    await user.type(screen.getByLabelText(/your answer/i), 'honest abe');
    await user.click(screen.getByRole('button', { name: /^answer$/i }));
    expect(await screen.findByText(/sorry, the correct response/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /close enough/i }));
    expect(await screen.findByText(/counted as correct/i)).toBeInTheDocument();
    // −$200 reversed and +$200 awarded: a swing of twice the stake.
    expect(screen.getByText('$200')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /continue/i }));

    // Round 2: miss the only clue, leaving −$200 so final is skipped and the
    // summary renders.
    await user.click(await screen.findByRole('button', { name: /science for \$400/i }));
    await answerClue(user, 'einstein');
    expect(await screen.findByText(/final score: -\$200/i)).toBeInTheDocument();
    expect(screen.getByText(/close enough/i)).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 answered correctly/i)).toBeInTheDocument();
  });

  it('plays final jeopardy with a wager', async () => {
    mockApi([
      { correct: true, score: 95, correct_response: 'Abraham Lincoln' },
      { correct: true, score: 95, correct_response: 'Newton' },
      { correct: true, score: 95, correct_response: 'the Jordan' },
    ]);
    const user = userEvent.setup();
    renderAt('/play');

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    await answerClue(user, 'lincoln');
    await user.click(await screen.findByRole('button', { name: /science for \$400/i }));
    await answerClue(user, 'newton');

    // Final: category shown, wager $500 of $600, answer correctly → $1,100.
    expect(await screen.findByText('WORLD RIVERS')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/your wager/i), '500');
    await user.click(screen.getByRole('button', { name: /^wager$/i }));
    expect(await screen.findByText(/final clue/i)).toBeInTheDocument();
    await answerClue(user, 'jordan');
    expect(await screen.findByText(/final score: \$1,100/i)).toBeInTheDocument();
  });

  it('routes a daily double through the wager dialog', async () => {
    const ddBoard = {
      round: 1,
      categories: [{ category: 'PRESIDENTS', clues: [makeClue(1, 1, 200, true)] }],
    };
    mockApi([{ correct: false, score: 5, correct_response: 'Lincoln' }], {
      1: ddBoard,
      2: round2,
    });
    const user = userEvent.setup();
    renderAt('/play');

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    // Wager dialog appears before the clue text.
    expect(await screen.findByText(/daily double!/i)).toBeInTheDocument();
    expect(screen.queryByText(/clue number 1/i)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/your wager/i), '700');
    await user.click(screen.getByRole('button', { name: /^wager$/i }));

    expect(await screen.findByText(/clue number 1/i)).toBeInTheDocument();
    expect(screen.getByText(/\$700 at stake/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/your answer/i), 'washington');
    await user.click(screen.getByRole('button', { name: /^answer$/i }));
    // wager lost: shown in the feedback and reflected in the header score
    expect(await screen.findAllByText(/-\$700/i)).toHaveLength(2);
  });

  it('pass scores zero on a normal clue', async () => {
    mockApi([{ correct: false, score: 0, correct_response: 'Abraham Lincoln' }]);
    const user = userEvent.setup();
    renderAt('/play');

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    await user.click(screen.getByRole('button', { name: /pass/i }));
    expect(await screen.findByText(/passed\./i)).toBeInTheDocument();
  });

  it('shows an error state when the board fails to load', async () => {
    // Membership must still resolve, or the guard renders "accounts
    // unavailable" instead of the board's own error state.
    vi.stubGlobal(
      'fetch',
      asMember(() => Promise.reject(new Error('connection refused'))),
    );
    renderAt('/play');
    expect(await screen.findByText(/couldn’t load the game/i)).toBeInTheDocument();
  });
});
