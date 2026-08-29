import { useEffect, useReducer } from 'react';
import { api } from './api';
import Board from './components/Board';
import ClueModal from './components/ClueModal';
import Summary from './components/Summary';
import { gameReducer, initialState } from './game/reducer';
import type { ClueResult } from './game/types';
import { formatMoney } from './game/types';

export default function App() {
  const [state, dispatch] = useReducer(gameReducer, initialState);

  useEffect(() => {
    if (state.phase !== 'loading') return;
    let cancelled = false;
    api
      .board()
      .then((board) => !cancelled && dispatch({ type: 'boardLoaded', board }))
      .catch((e: Error) => !cancelled && dispatch({ type: 'loadFailed', message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [state.phase]);

  const active =
    state.activeClueId !== null && state.board
      ? state.board.categories
          .flatMap((category) =>
            category.clues.map((clue) => ({ clue, category: category.category })),
          )
          .find(({ clue }) => clue.id === state.activeClueId)
      : undefined;

  // Results in board order for the end-of-game review.
  const orderedResults: ClueResult[] = state.board
    ? state.board.categories
        .flatMap((category) => category.clues)
        .map((clue) => state.results[clue.id])
        .filter((result) => result !== undefined)
    : [];

  return (
    <main className="app">
      <header className="app__header">
        <h1>Jeopardy!</h1>
        {(state.phase === 'board' || state.phase === 'clue') && (
          <div className="app__score" aria-live="polite">
            <span>{formatMoney(state.score)}</span>
            {state.phase === 'board' && (
              <button className="app__end" onClick={() => dispatch({ type: 'gameEnded' })}>
                End game
              </button>
            )}
          </div>
        )}
      </header>

      {state.phase === 'loading' && <p className="status">Loading board…</p>}

      {state.phase === 'error' && (
        <div className="status status--error">
          <p>Couldn’t load the board: {state.error}</p>
          <p>Is the API running (`pnpm dev`)? Has the data been ingested (`pnpm data:ingest`)?</p>
          <button onClick={() => dispatch({ type: 'restarted' })}>Retry</button>
        </div>
      )}

      {(state.phase === 'board' || state.phase === 'clue') && state.board && (
        <Board
          board={state.board}
          results={state.results}
          onSelect={(clueId) => dispatch({ type: 'clueSelected', clueId })}
        />
      )}

      {state.phase === 'clue' && active && (
        <div className="overlay">
          <ClueModal
            clue={active.clue}
            category={active.category}
            result={state.results[active.clue.id]}
            onResolve={(result) => dispatch({ type: 'clueResolved', result })}
            onClose={() => dispatch({ type: 'clueClosed' })}
          />
        </div>
      )}

      {state.phase === 'summary' && (
        <Summary
          score={state.score}
          results={orderedResults}
          onRestart={() => dispatch({ type: 'restarted' })}
        />
      )}
    </main>
  );
}
