import type { Clue } from '../api';

// The record of one played clue, kept for scoring and the end-of-game review.
export interface ClueResult {
  clue: Clue;
  category: string;
  guess: string | null; // null = passed (or gave no answer on a wagered clue)
  correct: boolean;
  similarity: number;
  correctResponse: string;
  /** Amount that was at stake: the board value, or the wager. */
  stake: number;
  delta: number;
  /**
   * The judge called this wrong and the player overruled it ("close enough").
   * Kept distinct from a plain `correct` so the review can be honest about
   * which answers the matcher and the player disagreed on.
   */
  overridden?: boolean;
}

export function formatMoney(amount: number): string {
  // `-0 < 0` is false, so negative zero slips past the sign branch and then
  // prints its own sign: "$-0". It arises for real — a $0 Final wager lost.
  if (Object.is(amount, -0)) return '$0';
  return amount < 0 ? `-$${Math.abs(amount).toLocaleString()}` : `$${amount.toLocaleString()}`;
}
