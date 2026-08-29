import type { ClueResult } from '../game/types';
import { formatMoney } from '../game/types';

interface SummaryProps {
  score: number;
  results: ClueResult[];
  onRestart: () => void;
}

export default function Summary({ score, results, onRestart }: SummaryProps) {
  const attempted = results.filter((r) => r.guess !== null);
  const right = attempted.filter((r) => r.correct).length;
  return (
    <div className="summary">
      <h2>Final score: {formatMoney(score)}</h2>
      <p>
        {right} of {attempted.length} answered correctly
        {results.length - attempted.length > 0 && `, ${results.length - attempted.length} passed`}.
      </p>
      <button onClick={onRestart}>Play again</button>
      <ul className="summary__list">
        {results.map((result) => (
          <li key={result.clue.id} className={result.correct ? 'summary__right' : 'summary__wrong'}>
            <span className="summary__meta">
              {result.category} — {formatMoney(result.clue.value ?? 0)}
            </span>
            <span className="summary__clue">{result.clue.clue_text}</span>
            <span>
              {result.correct
                ? '✓'
                : result.guess === null
                  ? '— passed'
                  : `✗ you said “${result.guess}”`}
              {' · '}
              {result.correctResponse}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
