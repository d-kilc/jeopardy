// Offers to upload games played before accounts existed.
//
// Deliberately an offer, not an automatic upload: this is someone's data, and
// silently syncing it the moment they sign in is a surprise. It disappears
// once there is nothing left to import.

import { useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { importLocalGames, localGameCount } from '@/game/history';

export default function ImportLocalHistory({ onImported }: { onImported: () => void }) {
  const { getToken } = useAuth();
  const [count, setCount] = useState(() => localGameCount());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (count === 0) return null;

  async function importGames() {
    setBusy(true);
    setFailed(false);
    try {
      const token = await getToken();
      if (!token) return;
      await importLocalGames(token);
      setCount(0);
      onImported();
    } catch {
      // The local games are still on disk — importLocalGames only clears them
      // after every upload succeeds, so retrying is safe and loses nothing.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
        <div>
          <p className="font-medium">
            {count} {count === 1 ? 'game' : 'games'} saved on this device
          </p>
          <p className="text-sm text-muted-foreground">
            Played before you signed in. Add them to your account to keep them everywhere.
          </p>
          {failed && (
            <p className="mt-1 text-sm text-destructive" role="alert">
              Import failed — nothing was lost, try again.
            </p>
          )}
        </div>
        <Button onClick={() => void importGames()} disabled={busy}>
          {busy ? 'Importing…' : 'Import'}
        </Button>
      </CardContent>
    </Card>
  );
}
