import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, type EpisodeInfo, type SeasonInfo } from '@/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { playedEpisodes } from '@/game/stats';
import { useHistory } from '@/game/useHistory';
import { formatMoney } from '@/game/types';

export default function Episodes() {
  const [seasons, setSeasons] = useState<SeasonInfo[] | null>(null);
  const [season, setSeason] = useState<number | null>(null);
  const [episodes, setEpisodes] = useState<EpisodeInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { games } = useHistory();
  const played = playedEpisodes(games);

  useEffect(() => {
    api
      .seasons()
      .then(setSeasons)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (season === null) return;
    setEpisodes(null);
    let cancelled = false;
    api
      .episodes(season)
      .then((list) => !cancelled && setEpisodes(list))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [season]);

  if (error) {
    return <p className="mt-12 text-center text-lg text-destructive">Couldn’t load: {error}</p>;
  }
  if (!seasons) {
    return <p className="mt-12 text-center text-lg">Loading seasons…</p>;
  }

  return (
    <div className="mx-auto mt-4 grid max-w-3xl gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-gold">Play a historical episode</CardTitle>
          <CardDescription>
            {seasons.length} seasons of real games. Pick a season, then an air date. Episodes you’ve
            played are marked with your score.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {seasons.map((info) => (
            <Button
              key={info.season}
              variant={info.season === season ? 'default' : 'secondary'}
              size="sm"
              onClick={() => setSeason(info.season)}
            >
              S{info.season}
            </Button>
          ))}
        </CardContent>
      </Card>

      {season !== null && (
        <Card>
          <CardHeader>
            <CardTitle className="text-gold">Season {season}</CardTitle>
            <CardDescription>
              {seasons.find((s) => s.season === season)?.episodes} episodes,{' '}
              {seasons.find((s) => s.season === season)?.first_aired} –{' '}
              {seasons.find((s) => s.season === season)?.last_aired}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!episodes ? (
              <p>Loading episodes…</p>
            ) : (
              <ul className="grid gap-1">
                {episodes.map((episode) => {
                  const record = played.get(episode.air_date);
                  return (
                    <li
                      key={episode.air_date}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-1.5 last:border-0"
                    >
                      <span className="flex items-center gap-2">
                        {episode.air_date}
                        {!episode.complete && (
                          <Badge variant="secondary" title="Some clues went unrevealed on air">
                            partial
                          </Badge>
                        )}
                        {record && (
                          <Badge className="bg-gold text-black">
                            played · {formatMoney(record.score)}
                          </Badge>
                        )}
                      </span>
                      <Button asChild size="sm" variant={record ? 'secondary' : 'default'}>
                        <Link to={`/play?date=${episode.air_date}`}>
                          {record ? 'Replay' : 'Play'}
                        </Link>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
