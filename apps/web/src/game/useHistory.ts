// Loads the signed-in player's history from the server.

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { fetchHistory } from '@/game/history';
import type { GameRecord } from '@/game/stats';

export interface History {
  games: GameRecord[];
  /** True until the first load settles — distinct from "no games". */
  loading: boolean;
  error: boolean;
  reload: () => void;
}

export function useHistory(): History {
  const { getToken } = useAuth();
  const [games, setGames] = useState<GameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const token = await getToken();
        // No token means signed out; the route guard is already redirecting,
        // so this should render nothing rather than an error.
        const loaded = token ? await fetchHistory(token) : [];
        if (!cancelled) setGames(loaded);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      // Stops a slow response from overwriting newer state after unmount.
      cancelled = true;
    };
  }, [getToken, nonce]);

  return { games, loading, error, reload };
}
