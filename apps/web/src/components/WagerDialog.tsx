import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { playFlourish } from '@/game/sounds';
import { formatMoney } from '@/game/types';

interface WagerDialogProps {
  title: string;
  sounds?: boolean;
  category: string;
  score: number;
  min: number;
  max: number;
  onWager: (amount: number) => void;
}

export default function WagerDialog({
  title,
  sounds = false,
  category,
  score,
  min,
  max,
  onWager,
}: WagerDialogProps) {
  const [raw, setRaw] = useState('');

  useEffect(() => {
    playFlourish(sounds);
    // Play once on reveal only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const amount = Number(raw);
  // An empty box is not a wager. `Number('')` is 0, which is a legal Final
  // wager, so submitting untouched silently staked $0 while the field appeared
  // to read the maximum — that was only ever the placeholder.
  const valid = raw.trim() !== '' && Number.isInteger(amount) && amount >= min && amount <= max;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (valid) onWager(amount);
  }

  return (
    <Dialog open>
      <DialogContent
        className="top-[8%] translate-y-0 sm:top-1/2 sm:max-w-md sm:-translate-y-1/2"
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="animate-dd-flourish text-center text-3xl font-black tracking-wide text-gold uppercase text-shadow-board">
            {title}
          </DialogTitle>
          <DialogDescription className="text-base text-foreground">
            The category: <span className="font-bold text-gold uppercase">{category}</span>
          </DialogDescription>
        </DialogHeader>
        <p className="text-muted-foreground">
          Your score: {formatMoney(score)}. Wager between {formatMoney(min)} and {formatMoney(max)}.
        </p>
        <form className="flex items-center gap-2" onSubmit={handleSubmit}>
          {/* The placeholder is a prompt, not the maximum: a bare number there
              reads as a filled-in value, which is how an untouched field looked
              like a real wager. */}
          <Input
            autoFocus
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={1}
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            placeholder="Enter an amount"
            aria-label="Your wager"
            className="flex-1"
          />
          <Button type="submit" disabled={!valid}>
            Wager
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
