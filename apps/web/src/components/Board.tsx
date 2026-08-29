import type { Board as BoardData } from '../api';
import type { ClueResult } from '../game/types';
import { formatMoney } from '../game/types';

interface BoardProps {
  board: BoardData;
  results: Record<number, ClueResult>;
  onSelect: (clueId: number) => void;
}

export default function Board({ board, results, onSelect }: BoardProps) {
  const rows = Math.max(...board.categories.map((c) => c.clues.length));
  return (
    <div
      className="board"
      style={{ gridTemplateColumns: `repeat(${board.categories.length}, 1fr)` }}
    >
      {board.categories.map((category) => (
        <div
          key={category.category}
          className="board__category"
          title={category.clues[0]?.comments ?? ''}
        >
          {category.category}
        </div>
      ))}
      {Array.from({ length: rows }, (_, row) =>
        board.categories.map((category) => {
          const clue = category.clues[row];
          if (!clue) {
            return <div key={`${category.category}-${row}`} className="board__cell" />;
          }
          const played = results[clue.id] !== undefined;
          return (
            <button
              key={clue.id}
              className="board__cell board__clue"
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
