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
}

export function formatMoney(amount: number): string {
  return amount < 0 ? `-$${Math.abs(amount).toLocaleString()}` : `$${amount.toLocaleString()}`;
}
