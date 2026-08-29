import { useSyncExternalStore, type CSSProperties } from 'react';
import type { Board as BoardData } from '@/api';
import type { ClueResult } from '@/game/types';
import { formatMoney } from '@/game/types';

interface BoardProps {
  board: BoardData;
  results: Record<number, ClueResult>;
  onSelect: (clueId: number) => void;
}

const MOBILE_QUERY = '(max-width: 639px)';

/** True below Tailwind's sm breakpoint; false where matchMedia is unavailable (jsdom). */
function useIsMobile(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia?.(MOBILE_QUERY);
      if (!media) return () => {};
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia?.(MOBILE_QUERY).matches ?? false,
  );
}

function cellStyle(index: number): CSSProperties {
  return { '--cell-index': index } as CSSProperties;
}

const CELL =
  'flex items-center justify-center border-2 border-black bg-board text-center animate-cell-reveal';
const HEADER_CELL = `${CELL} leading-tight font-extrabold uppercase`;

function ClueCell({
  clue,
  category,
  played,
  index,
  className,
  onSelect,
}: {
  clue: BoardData['categories'][number]['clues'][number];
  category: string;
  played: boolean;
  index: number;
  className: string;
  onSelect: (clueId: number) => void;
}) {
  return (
    <button
      className={`${CELL} ${className} font-extrabold text-gold text-shadow-board transition-colors not-disabled:cursor-pointer not-disabled:hover:bg-board-hover focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-gold/80 focus-visible:outline-none disabled:text-transparent disabled:text-shadow-none`}
      style={cellStyle(index)}
      disabled={played}
      onClick={() => onSelect(clue.id)}
      aria-label={`${category} for ${formatMoney(clue.value ?? 0)}`}
    >
      {played ? '' : formatMoney(clue.value ?? 0)}
    </button>
  );
}

/** Phone layout: transposed — categories run down the left column, each
 * category's clues extend rightward as a row. Fits a phone screen without
 * scrolling. */
function MobileBoard({ board, results, onSelect }: BoardProps) {
  const clueColumns = Math.max(...board.categories.map((c) => c.clues.length));
  return (
    <div
      className="mt-3 grid gap-1"
      style={{ gridTemplateColumns: `minmax(0, 1.7fr) repeat(${clueColumns}, 1fr)` }}
      aria-label="Game board"
      id="board"
      tabIndex={-1}
    >
      {board.categories.map((category, row) => (
        // Categories can share a name across air dates, so key by position.
        <div key={row} className="contents">
          <div
            className={`${HEADER_CELL} min-h-14 px-1 py-1 text-[9px]`}
            style={cellStyle(row * (clueColumns + 1))}
            title={category.clues[0]?.comments ?? ''}
          >
            {category.category}
          </div>
          {Array.from({ length: clueColumns }, (_, column) => {
            const clue = category.clues[column];
            if (!clue) {
              return (
                <div
                  key={column}
                  className={CELL}
                  style={cellStyle(row * (clueColumns + 1) + column + 1)}
                />
              );
            }
            return (
              <ClueCell
                key={clue.id}
                clue={clue}
                category={category.category}
                played={results[clue.id] !== undefined}
                index={row * (clueColumns + 1) + column + 1}
                className="min-h-14 px-0.5 py-1 text-[13px]"
                onSelect={onSelect}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Desktop layout: the classic grid — categories across the top, values below. */
function DesktopBoard({ board, results, onSelect }: BoardProps) {
  const rows = Math.max(...board.categories.map((c) => c.clues.length));
  const columns = board.categories.length;
  return (
    <div className="mt-4 overflow-x-auto pb-2" aria-label="Game board" id="board" tabIndex={-1}>
      <div
        className="grid min-w-[40rem] gap-1.5"
        style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
      >
        {board.categories.map((category, column) => (
          <div
            key={column}
            className={`${HEADER_CELL} min-h-18 p-1.5 text-xs`}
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
              return <div key={`${column}-${row}`} className={CELL} style={cellStyle(index)} />;
            }
            return (
              <ClueCell
                key={clue.id}
                clue={clue}
                category={category.category}
                played={results[clue.id] !== undefined}
                index={index}
                className="min-h-18 p-1.5 text-2xl"
                onSelect={onSelect}
              />
            );
          }),
        )}
      </div>
    </div>
  );
}

export default function Board(props: BoardProps) {
  return useIsMobile() ? <MobileBoard {...props} /> : <DesktopBoard {...props} />;
}
