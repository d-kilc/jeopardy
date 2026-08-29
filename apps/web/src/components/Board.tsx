import type { Board as BoardData } from '@/api';
import type { ClueResult } from '@/game/types';
import { formatMoney } from '@/game/types';

interface BoardProps {
  board: BoardData;
  results: Record<number, ClueResult>;
  onSelect: (clueId: number) => void;
}

export default function Board({ board, results, onSelect }: BoardProps) {
  const rows = Math.max(...board.categories.map((c) => c.clues.length));
  const cell =
    'flex min-h-18 items-center justify-center border-2 border-black bg-board p-1.5 text-center';
  return (
    <div
      className="mt-4 grid gap-1.5"
      style={{ gridTemplateColumns: `repeat(${board.categories.length}, 1fr)` }}
    >
      {board.categories.map((category, column) => (
        <div
          // Two categories can share a name (different air dates), so key by column.
          key={column}
          className={`${cell} text-xs leading-tight font-extrabold uppercase`}
          title={category.clues[0]?.comments ?? ''}
        >
          {category.category}
        </div>
      ))}
      {Array.from({ length: rows }, (_, row) =>
        board.categories.map((category, column) => {
          const clue = category.clues[row];
          if (!clue) {
            return <div key={`${column}-${row}`} className={cell} />;
          }
          const played = results[clue.id] !== undefined;
          return (
            <button
              key={clue.id}
              className={`${cell} text-2xl font-extrabold text-gold text-shadow-board transition-colors not-disabled:cursor-pointer not-disabled:hover:bg-board-hover disabled:text-transparent disabled:text-shadow-none`}
              disabled={played}
              onClick={() => onSelect(clue.id)}
              aria-label={`${category.category} for ${formatMoney(clue.value ?? 0)}`}
            >
              {played ? '' : formatMoney(clue.value ?? 0)}
            </button>
          );
        }),
      )}
    </div>
  );
}
