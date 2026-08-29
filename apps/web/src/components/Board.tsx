import type { CSSProperties } from 'react';
import type { Board as BoardData } from '@/api';
import type { ClueResult } from '@/game/types';
import { formatMoney } from '@/game/types';

interface BoardProps {
  board: BoardData;
  results: Record<number, ClueResult>;
  onSelect: (clueId: number) => void;
}

function cellStyle(index: number): CSSProperties {
  return { '--cell-index': index } as CSSProperties;
}

export default function Board({ board, results, onSelect }: BoardProps) {
  const rows = Math.max(...board.categories.map((c) => c.clues.length));
  const columns = board.categories.length;
  const cell =
    'flex min-h-18 items-center justify-center border-2 border-black bg-board p-1.5 text-center animate-cell-reveal';
  return (
    <div className="mt-4 overflow-x-auto pb-2" aria-label="Game board" id="board" tabIndex={-1}>
      <div
        className="grid min-w-[40rem] gap-1.5"
        style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
      >
        {board.categories.map((category, column) => (
          <div
            // Two categories can share a name (different air dates), so key by column.
            key={column}
            className={`${cell} text-xs leading-tight font-extrabold uppercase`}
            style={cellStyle(column)}
            title={category.clues[0]?.comments ?? ''}
          >
            {category.category}
          </div>
        ))}
        {Array.from({ length: rows }, (_, row) =>
          board.categories.map((category, column) => {
            const clue = category.clues[row];
            const index = (row + 1) * columns + column;
            if (!clue) {
              return <div key={`${column}-${row}`} className={cell} style={cellStyle(index)} />;
            }
            const played = results[clue.id] !== undefined;
            return (
              <button
                key={clue.id}
                className={`${cell} text-2xl font-extrabold text-gold text-shadow-board transition-colors not-disabled:cursor-pointer not-disabled:hover:bg-board-hover focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-gold/80 focus-visible:outline-none disabled:text-transparent disabled:text-shadow-none`}
                style={cellStyle(index)}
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
    </div>
  );
}
