import { useState, type FormEvent } from 'react';
import { api, type Clue } from '../api';
import type { ClueResult } from '../game/types';
import { formatMoney } from '../game/types';

interface ClueModalProps {
  clue: Clue;
  category: string;
  result: ClueResult | undefined;
  onResolve: (result: ClueResult) => void;
  onClose: () => void;
}

export default function ClueModal({ clue, category, result, onResolve, onClose }: ClueModalProps) {
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = clue.value ?? 0;

  async function resolve(submitted: string | null) {
    setBusy(true);
    setError(null);
    try {
      const check = await api.checkAnswer(clue.id, submitted ?? '');
      const passed = submitted === null;
      const correct = !passed && check.correct;
      onResolve({
        clue,
        category,
        guess: submitted,
        correct,
        similarity: check.score,
        correctResponse: check.correct_response,
        delta: passed ? 0 : correct ? value : -value,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (guess.trim()) void resolve(guess.trim());
  }

  return (
    <div className="clue">
      <p className="clue__meta">
        {category} — {formatMoney(value)}
      </p>
      <p className="clue__text">{clue.clue_text}</p>

      {result === undefined ? (
        <form className="clue__form" onSubmit={handleSubmit}>
          <input
            autoFocus
            value={guess}
            onChange={(event) => setGuess(event.target.value)}
            placeholder="What is…?"
            aria-label="Your answer"
            disabled={busy}
          />
          <button type="submit" disabled={busy || !guess.trim()}>
            Answer
          </button>
          <button
            type="button"
            className="clue__pass"
            disabled={busy}
            onClick={() => void resolve(null)}
          >
            Pass
          </button>
          {error && <p className="status status--error">{error} — try again.</p>}
        </form>
      ) : (
        <div className="clue__feedback">
          {result.guess === null ? (
            <p>Passed. The correct response: “{result.correctResponse}”</p>
          ) : result.correct ? (
            <p className="clue__right">
              Correct! “{result.correctResponse}” — {formatMoney(result.delta)}
            </p>
          ) : (
            <p className="clue__wrong">
              Sorry, the correct response: “{result.correctResponse}” ({formatMoney(result.delta)})
            </p>
          )}
          <button autoFocus onClick={onClose}>
            Back to board
          </button>
        </div>
      )}
    </div>
  );
}
