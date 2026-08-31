import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useHistory } from '@/game/useHistory';
import { summarize, type CategoryStrength } from '@/game/stats';
import ImportLocalHistory from '@/components/ImportLocalHistory';
import { formatMoney } from '@/game/types';

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardHeader className="pb-0">
        <CardTitle className="text-sm font-bold tracking-wide uppercase opacity-70">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-3xl font-black text-gold text-shadow-board">{value}</CardContent>
    </Card>
  );
}

function StrengthList({ title, items }: { title: string; items: CategoryStrength[] }) {
  if (items.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-gold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-1 text-sm">
          {items.map((item) => (
            <li key={item.category} className="flex justify-between gap-4">
              <span className="uppercase">{item.category}</span>
              <span className="text-muted-foreground">
                {item.right}/{item.total} ({Math.round(item.rate * 100)}%)
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export default function Stats() {
  const { games, loading, error, reload } = useHistory();
  const summary = summarize(games);

  if (loading) {
    return (
      <p className="mt-16 text-center text-muted-foreground" role="status">
        Loading your history…
      </p>
    );
  }

  if (error) {
    return (
      <div className="mt-16 text-center">
        <p className="text-lg text-muted-foreground">Could not load your history.</p>
        <Button className="mt-6" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="mt-16 text-center">
        <p className="text-lg text-muted-foreground">No games on the books yet.</p>
        <Button asChild className="mt-6">
          <Link to="/play">Play your first game</Link>
        </Button>
        <ImportLocalHistory onImported={reload} />
      </div>
    );
  }

  return (
    <div className="mx-auto mt-4 grid max-w-3xl gap-4">
      <ImportLocalHistory onImported={reload} />
      <div className="grid gap-4 sm:grid-cols-4">
        <StatTile label="Games" value={String(summary.games)} />
        <StatTile label="Best score" value={formatMoney(summary.bestScore)} />
        <StatTile label="Avg score" value={formatMoney(summary.averageScore)} />
        <StatTile label="Avg Coryat" value={formatMoney(summary.averageCoryat)} />
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Coryat score counts board values only — wagers factored out — the standard measure of raw
        clue-answering ability.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <StrengthList title="Strongest categories" items={summary.strongest} />
        <StrengthList title="Weakest categories" items={summary.weakest} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-gold">Recent games</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-1 text-sm">
            {games.slice(0, 10).map((game) => (
              <li key={game.playedAt} className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  {new Date(game.playedAt).toLocaleDateString()}
                  {game.mode === 'episode' && game.episodeDate && (
                    <span className="ml-2 text-xs uppercase">ep. {game.episodeDate}</span>
                  )}
                </span>
                <span>
                  {formatMoney(game.score)} · Coryat {formatMoney(game.coryat)} · {game.right}✓{' '}
                  {game.wrong}✗
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
