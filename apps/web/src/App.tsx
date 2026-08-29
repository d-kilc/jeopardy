import { useEffect, useReducer } from 'react';
import { api, type Clue } from '@/api';
import Board from '@/components/Board';
import ClueModal from '@/components/ClueModal';
import Summary from '@/components/Summary';
import WagerDialog from '@/components/WagerDialog';
import { Button } from '@/components/ui/button';
import { dailyDoubleMaxWager, finalMaxWager, gameReducer, initialState } from '@/game/reducer';
import { formatMoney } from '@/game/types';

function roundLabel(phase: string, round: number): string {
  if (phase === 'loadingFinal' || phase === 'finalWager' || phase === 'finalClue') {
    return 'Final Jeopardy!';
  }
  return round === 1 ? 'Round 1' : 'Round 2 — Double Jeopardy!';
}

export default function App() {
  const [state, dispatch] = useReducer(gameReducer, initialState);

  useEffect(() => {
    if (state.phase !== 'loading') return;
    let cancelled = false;
    api
      .board(state.round)
      .then((board) => !cancelled && dispatch({ type: 'boardLoaded', board }))
      .catch((e: Error) => !cancelled && dispatch({ type: 'loadFailed', message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [state.phase, state.round]);

  useEffect(() => {
    if (state.phase !== 'loadingFinal') return;
    let cancelled = false;
    api
      .final()
      .then((final) => !cancelled && dispatch({ type: 'finalLoaded', final }))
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

  // Final Jeopardy! as a Clue-shaped object so ClueModal and the review work.
  const finalAsClue: Clue | null = state.final
    ? {
        id: state.final.id,
        round: 3,
        value: null,
        category: state.final.category,
        comments: state.final.comments,
        clue_text: state.final.clue_text,
        air_date: null,
        daily_double: false,
      }
    : null;

  const inGame = state.phase === 'board' || state.phase === 'clue' || state.phase === 'wager';

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-4">
          <h1 className="my-2 text-4xl font-black tracking-wider text-gold uppercase text-shadow-board">
            Jeopardy!
          </h1>
          {state.phase !== 'loading' && state.phase !== 'error' && state.phase !== 'summary' && (
            <span className="text-sm font-bold tracking-wide uppercase opacity-80">
              {roundLabel(state.phase, state.round)}
            </span>
          )}
        </div>
        {inGame && (
          <div className="flex items-center gap-4" aria-live="polite">
            <span className="text-2xl font-bold text-gold text-shadow-board">
              {formatMoney(state.score)}
            </span>
            {state.phase === 'board' && (
              <Button variant="outline" onClick={() => dispatch({ type: 'roundEnded' })}>
                {state.round === 1 ? 'Next round' : 'Final Jeopardy!'}
              </Button>
            )}
          </div>
        )}
      </header>

      {(state.phase === 'loading' || state.phase === 'loadingFinal') && (
        <p className="mt-12 text-center text-lg">Loading…</p>
      )}

      {state.phase === 'error' && (
        <div className="mt-12 space-y-3 text-center text-lg text-destructive">
          <p>Couldn’t load the game: {state.error}</p>
          <p>Is the API running (`pnpm dev`)? Has the data been ingested (`pnpm data:ingest`)?</p>
          <Button onClick={() => dispatch({ type: 'restarted' })}>Retry</Button>
        </div>
      )}

      {inGame && state.board && (
        <Board
          board={state.board}
          results={state.results}
          onSelect={(clueId) => dispatch({ type: 'clueSelected', clueId })}
        />
      )}

      {state.phase === 'wager' && active && (
        <WagerDialog
          title="Daily Double!"
          category={active.category}
          score={state.score}
          min={5}
          max={dailyDoubleMaxWager(state.score, state.round)}
          onWager={(amount) => dispatch({ type: 'wagerPlaced', amount })}
        />
      )}

      {state.phase === 'clue' && active && (
        <ClueModal
          clue={active.clue}
          category={active.category}
          headline={
            state.wager !== null
              ? `${active.category} — Daily Double — ${formatMoney(state.wager)} at stake`
              : `${active.category} — ${formatMoney(active.clue.value ?? 0)}`
          }
          stake={state.wager ?? active.clue.value ?? 0}
          passCostsStake={state.wager !== null}
          result={state.results[active.clue.id]}
          onResolve={(result) => dispatch({ type: 'clueResolved', result })}
          onClose={() => dispatch({ type: 'clueClosed' })}
        />
      )}

      {state.phase === 'finalWager' && state.final && (
        <WagerDialog
          title="Final Jeopardy!"
          category={state.final.category}
          score={state.score}
          min={0}
          max={finalMaxWager(state.score)}
          onWager={(amount) => dispatch({ type: 'finalWagerPlaced', amount })}
        />
      )}

      {state.phase === 'finalClue' && finalAsClue && (
        <ClueModal
          clue={finalAsClue}
          category={finalAsClue.category}
          headline={`Final Jeopardy! — ${finalAsClue.category} — ${formatMoney(state.wager ?? 0)} at stake`}
          stake={state.wager ?? 0}
          passCostsStake
          result={state.results[finalAsClue.id]}
          onResolve={(result) => dispatch({ type: 'finalResolved', result })}
          onClose={() => dispatch({ type: 'finalClosed' })}
        />
      )}

      {state.phase === 'summary' && (
        <Summary
          score={state.score}
          results={state.review}
          skippedFinal={state.skippedFinal}
          onRestart={() => dispatch({ type: 'restarted' })}
        />
      )}
    </main>
  );
}
