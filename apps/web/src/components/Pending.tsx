// A status line for work that is usually too quick to be worth announcing.

import { useEffect, useState } from 'react';

/**
 * Renders nothing until the wait is long enough to notice.
 *
 * The membership check behind the route guard normally answers in well under a
 * tenth of a second, and announcing that trades a blank frame for a flashed
 * one. Staying silent until the delay elapses keeps the fast path quiet while a
 * slow API — a cold start, a bad connection — stops reading as a broken page.
 */
export default function Pending({
  children,
  className = 'mt-16 text-center text-muted-foreground',
  delayMs = 250,
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  if (!waited) return null;
  return (
    <p className={className} role="status">
      {children}
    </p>
  );
}
