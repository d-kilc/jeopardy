import { useEffect, useReducer, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, type Clue } from '@/api';
import Board from '@/components/Board';
import ClueModal from '@/components/ClueModal';
import Summary from '@/components/Summary';
import WagerDialog from '@/components/WagerDialog';
import { Button } from '@/components/ui/button';
import { dailyDoubleMaxWager, finalMaxWager, gameReducer, initialState } from '@/game/reducer';
import { useAuth } from '@/auth/AuthProvider';
import { accountApi } from '@/api';
import { toBody } from '@/game/history';
import { buildRecord } from '@/game/stats';
import { formatMoney } from '@/game/types';
import { useSettings } from '@/settings';

function newSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

function roundLabel(phase: string, round: number): string {
  if (phase === 'loadingFinal' || phase === 'finalWager' || phase === 'finalClue') {
    return 'Final Jeopardy!';
  }
  return round === 1 ? 'Round 1' : 'Round 2 — Double Jeopardy!';
}

export default function Play() {
  const { getToken } = useAuth();
  const [state, dispatch] = useReducer(gameReducer, initialState);
  const { settings } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const [copied, setCopied] = useState(false);
  const recordedRef = useRef(false);
  const episodeDate = searchParams.get('date');
  const seed = searchParams.get('seed');

  // Random games get a seed in the URL, so any board is shareable by link.
  // Episode games are identified by date instead.
  useEffect(() => {
    if (!seed && !episodeDate) setSearchParams({ seed: newSeed() }, { replace: true });
  }, [seed, episodeDate, setSearchParams]);

  function startNewGame() {
    setSearchParams({ seed: newSeed() }, { replace: true });
    setCopied(false);
    recordedRef.current = false;
    dispatch({ type: 'restarted' });
  }

  // Record the finished game to the server exactly once per game. History is
  // server-side now (ADR 0004); a failure here is deliberately silent — losing
  // a stats row should never interrupt the end-of-game screen.
  useEffect(() => {
    if (state.phase !== 'summary' || recordedRef.current) return;
    recordedRef.current = true;
    const record = buildRecord(state.review, state.score, episodeDate);
    void (async () => {
      try {
        const token = await getToken();
        if (token) await accountApi.recordGame(token, toBody(record));
      } catch {
        // Best-effort: the game is over and the score is on screen either way.
      }
    })();
  }, [state.phase, state.review, state.score, episodeDate, getToken]);

  useEffect(() => {
    if (state.phase !== 'loading' || (!seed && !episodeDate)) return;
    let cancelled = false;
    api
      .board(state.round, episodeDate ? { date: episodeDate } : { era: settings.era, seed: seed! })
      .then((board) => !cancelled && dispatch({ type: 'boardLoaded', board }))
      .catch((e: Error) => !cancelled && dispatch({ type: 'loadFailed', message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [state.phase, state.round, seed, episodeDate, settings.era]);

  useEffect(() => {
    if (state.phase !== 'loadingFinal') return;
    let cancelled = false;
    api
      .final(episodeDate ? { date: episodeDate } : { seed: seed ?? undefined })
      .then((final) => !cancelled && dispatch({ type: 'finalLoaded', final }))
      .catch((e: Error) => !cancelled && dispatch({ type: 'loadFailed', message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [state.phase, seed, episodeDate]);

  function closeClueAndRefocus() {
    dispatch({ type: 'clueClosed' });
    // The originating cell is now disabled, so hand focus to the board itself.
    requestAnimationFrame(() => document.getElementById('board')?.focus());
  }

  async function shareBoard() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the URL bar still has the link.
    }
  }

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
    <div>
      {state.phase !== 'loading' && state.phase !== 'error' && (
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <span className="text-sm font-bold tracking-wide uppercase opacity-80">
            {roundLabel(state.phase, state.round)}
            {episodeDate && ` · Episode of ${episodeDate}`}
          </span>
          {inGame && (
            <div className="flex items-center gap-4" aria-live="polite">
              <span className="text-xl font-bold text-gold text-shadow-board sm:text-2xl">
                {formatMoney(state.score)}
              </span>
              {state.phase === 'board' && (
                <>
                  <Button variant="outline" onClick={() => void shareBoard()}>
                    {copied ? 'Copied!' : 'Share board'}
                  </Button>
                  <Button variant="outline" onClick={() => dispatch({ type: 'roundEnded' })}>
                    {state.round === 1 ? 'Next round' : 'Final Jeopardy!'}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {(state.phase === 'loading' || state.phase === 'loadingFinal') && (
        <p className="mt-12 text-center text-lg">Loading…</p>
      )}

      {state.phase === 'error' && (
        <div className="mt-12 space-y-3 text-center text-lg text-destructive">
          <p>Couldn’t load the game: {state.error}</p>
          <p>Is the API running (`pnpm dev`)? Has the data been ingested (`pnpm data:ingest`)?</p>
          <Button onClick={startNewGame}>Retry</Button>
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
          sounds={settings.sounds}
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
          timerSeconds={settings.timerSeconds}
          sounds={settings.sounds}
          result={state.results[active.clue.id]}
          onResolve={(result) => dispatch({ type: 'clueResolved', result })}
          onOverride={() => dispatch({ type: 'answerOverridden', clueId: active.clue.id })}
          onClose={closeClueAndRefocus}
        />
      )}

      {state.phase === 'finalWager' && state.final && (
        <WagerDialog
          title="Final Jeopardy!"
          sounds={settings.sounds}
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
          timerSeconds={settings.timerSeconds}
          sounds={settings.sounds}
          result={state.results[finalAsClue.id]}
          onResolve={(result) => dispatch({ type: 'finalResolved', result })}
          onOverride={() => dispatch({ type: 'answerOverridden', clueId: finalAsClue.id })}
          onClose={() => dispatch({ type: 'finalClosed' })}
        />
      )}

      {state.phase === 'summary' && (
        <Summary
          score={state.score}
          results={state.review}
          skippedFinal={state.skippedFinal}
          onRestart={startNewGame}
        />
      )}
    </div>
  );
}
