import { useEffect, useState } from 'react';
import { api, type Health } from './api';

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <main className="app">
      <h1>Jeopardy!</h1>
      {error && <p className="status status--error">API unreachable: {error}</p>}
      {health && (
        <p className="status">
          {health.clue_count != null
            ? `${health.clue_count.toLocaleString()} clues loaded — ready to play.`
            : 'API is up, but no clue database yet. Run `pnpm data:ingest` first.'}
        </p>
      )}
      <p>Game board coming soon (see docs/ROADMAP.md).</p>
    </main>
  );
}
