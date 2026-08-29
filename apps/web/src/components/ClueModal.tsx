import { useState, type FormEvent } from 'react';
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
  onResolve: (result: ClueResult) => void;
  onClose: () => void;
}

export default function ClueModal({
  clue,
  category,
  headline,
  stake,
  passCostsStake,
  result,
  onResolve,
  onClose,
}: ClueModalProps) {
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answered = result !== undefined;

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
        stake,
        delta: correct ? stake : passed && !passCostsStake ? 0 : -stake,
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
    <Dialog
      open
      onOpenChange={(open) => {
        // The only way out of an unanswered clue is answering or passing.
        if (!open && answered) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-xl"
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
                Correct! “{result.correctResponse}” — {formatMoney(result.delta)}
              </p>
            ) : (
              <p className="font-bold text-red-400">
                Sorry, the correct response: “{result.correctResponse}” ({formatMoney(result.delta)}
                )
              </p>
            )}
            <DialogFooter>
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
