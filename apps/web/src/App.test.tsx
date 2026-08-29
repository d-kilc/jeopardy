import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const board = {
  round: 1,
  categories: [
    {
      category: 'PRESIDENTS',
      clues: [
        {
          id: 1,
          round: 1,
          value: 200,
          category: 'PRESIDENTS',
          comments: null,
          clue_text: 'He was the 16th U.S. president',
          air_date: null,
        },
      ],
    },
  ],
};

function mockApi(checkResponse: { correct: boolean; score: number; correct_response: string }) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const body = String(url).includes('/api/board') ? board : checkResponse;
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    }),
  );
}

describe('App', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the board after loading', async () => {
    mockApi({ correct: true, score: 100, correct_response: 'Abraham Lincoln' });
    render(<App />);
    expect(await screen.findByText('PRESIDENTS')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /presidents for \$200/i })).toBeInTheDocument();
  });

  it('plays a clue correctly: answer, feedback, score update', async () => {
    mockApi({ correct: true, score: 95.0, correct_response: 'Abraham Lincoln' });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    expect(screen.getByText(/16th u\.s\. president/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/your answer/i), 'who is lincoln');
    await user.click(screen.getByRole('button', { name: /^answer$/i }));

    expect(await screen.findByText(/correct!/i)).toBeInTheDocument();
    // one-clue board: closing the feedback finishes the game
    await user.click(screen.getByRole('button', { name: /back to board/i }));
    expect(await screen.findByText(/final score: \$200/i)).toBeInTheDocument();
    expect(screen.getByText(/1 of 1 answered correctly/i)).toBeInTheDocument();
  });

  it('deducts on a wrong answer and shows the correct response', async () => {
    mockApi({ correct: false, score: 12.0, correct_response: 'Abraham Lincoln' });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    await user.type(screen.getByLabelText(/your answer/i), 'george washington');
    await user.click(screen.getByRole('button', { name: /^answer$/i }));

    expect(await screen.findByText(/abraham lincoln/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back to board/i }));
    expect(await screen.findByText(/final score: -\$200/i)).toBeInTheDocument();
  });

  it('scores zero on a pass', async () => {
    mockApi({ correct: false, score: 0, correct_response: 'Abraham Lincoln' });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /presidents for \$200/i }));
    await user.click(screen.getByRole('button', { name: /pass/i }));

    expect(await screen.findByText(/passed\. the correct response/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back to board/i }));
    expect(await screen.findByText(/final score: \$0/i)).toBeInTheDocument();
  });

  it('shows an error state when the board fails to load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection refused')));
    render(<App />);
    expect(await screen.findByText(/couldn’t load the board/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });
});
