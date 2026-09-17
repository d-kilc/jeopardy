import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type Clue } from '@/api';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { playCorrect, playTimesUp, playWrong } from '@/game/sounds';
import type { ClueResult } from '@/game/types';
import { formatMoney } from '@/game/types';

interface ClueModalProps {
  clue: Clue;
  category: string;
  headline: string;
  /** Amount won on a correct answer / lost on a wrong one. */
  stake: number;
  /** Wagered clues (Daily Double, Final) lose the stake even with no answer. */
  passCostsStake: boolean;
  result: ClueResult | undefined;
  /** Seconds allowed to answer; 0 or undefined = no timer. */
  timerSeconds?: number;
  /** Play sound effects on resolution. */
  sounds?: boolean;
  onResolve: (result: ClueResult) => void;
  /** "Close enough" — the player overrules a wrong judgment. */
  onOverride: () => void;
  onClose: () => void;
}

export default function ClueModal({
  clue,
  category,
  headline,
  stake,
  passCostsStake,
  result,
  timerSeconds = 0,
  sounds = false,
  onResolve,
  onOverride,
  onClose,
}: ClueModalProps) {
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(timerSeconds);
  const busyRef = useRef(false);
  const soundsRef = useRef(sounds);
  soundsRef.current = sounds;
  const answered = result !== undefined;

  const resolve = useCallback(
    async (submitted: string | null) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        const check = await api.checkAnswer(clue.id, submitted ?? '');
        const passed = submitted === null;
        const correct = !passed && check.correct;
        if (!passed) (correct ? playCorrect : playWrong)(sounds);
        onResolve({
          clue,
          category,
          guess: submitted,
          correct,
          similarity: check.score,
          correctResponse: check.correct_response,
          stake,
          delta: correct ? stake : passed && !passCostsStake ? 0 : -stake,
        });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [clue, category, stake, passCostsStake, sounds, onResolve],
  );

  // Countdown: running out of time resolves as "no answer".
  useEffect(() => {
    if (answered || timerSeconds <= 0) return;
    const startedAt = Date.now();
    const id = setInterval(() => {
      const left = timerSeconds - (Date.now() - startedAt) / 1000;
      setRemaining(Math.max(0, Math.ceil(left)));
      if (left <= 0) {
        clearInterval(id);
        playTimesUp(soundsRef.current);
        void resolve(null);
      }
    }, 200);
    return () => clearInterval(id);
  }, [answered, timerSeconds, resolve]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (guess.trim()) void resolve(guess.trim());
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // The only way out of an unanswered clue is answering or passing.
        if (!open && answered) onClose();
      }}
    >
      <DialogContent
        className="top-[8%] max-h-[85dvh] translate-y-0 overflow-y-auto sm:top-1/2 sm:max-w-xl sm:-translate-y-1/2"
        showCloseButton={false}
        onEscapeKeyDown={(event) => {
          if (!answered) event.preventDefault();
        }}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-bold tracking-wide text-gold uppercase">
            {headline}
          </DialogTitle>
          <DialogDescription className="text-lg leading-relaxed font-semibold text-foreground uppercase text-shadow-board">
            {clue.clue_text}
          </DialogDescription>
        </DialogHeader>

        {!answered && timerSeconds > 0 && (
          <div className="mx-auto w-full max-w-sm" aria-label={`${remaining} seconds remaining`}>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full transition-[width] duration-200 ${
                  remaining <= 3 ? 'bg-red-400' : 'bg-gold'
                }`}
                style={{ width: `${(remaining / timerSeconds) * 100}%` }}
              />
            </div>
            <p className="mt-1 text-center text-xs text-muted-foreground">{remaining}s</p>
          </div>
        )}

        {!answered ? (
          <form className="flex flex-wrap items-center gap-2" onSubmit={handleSubmit}>
            <Input
              autoFocus
              value={guess}
              onChange={(event) => setGuess(event.target.value)}
              placeholder="What is…?"
              aria-label="Your answer"
              disabled={busy}
              className="min-w-48 flex-1"
            />
            <Button type="submit" disabled={busy || !guess.trim()}>
              Answer
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => void resolve(null)}
            >
              {passCostsStake ? "I don't know" : 'Pass'}
            </Button>
            {error && <p className="w-full text-destructive">{error} — try again.</p>}
          </form>
        ) : (
          <>
            {result.guess === null ? (
              <p className={result.delta < 0 ? 'font-bold text-red-400' : ''}>
                {result.delta < 0 ? `No answer (${formatMoney(result.delta)}). ` : 'Passed. '}
                The correct response: “{result.correctResponse}”
              </p>
            ) : result.correct ? (
              <p className="font-bold text-green-400">
                {/* Say which of the two it was: the matcher agreeing and the
                    player overruling it are different things. */}
                {result.overridden ? 'Counted as correct.' : 'Correct!'} “{result.correctResponse}”
                — {formatMoney(result.delta)}
              </p>
            ) : (
              <p className="font-bold text-red-400">
                Sorry, the correct response: “{result.correctResponse}” ({formatMoney(result.delta)}
                )
              </p>
            )}
            <DialogFooter>
              {/* Matching is fuzzy and sometimes wrong. A pass is not
                  overrulable — there was no answer to judge. */}
              {!result.correct && result.guess !== null && (
                <Button
                  variant="outline"
                  onClick={() => {
                    playCorrect(sounds);
                    onOverride();
                  }}
                >
                  Close enough
                </Button>
              )}
              <Button autoFocus onClick={onClose}>
                Continue
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
