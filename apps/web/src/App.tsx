import { Navigate, Route, Routes, useLocation } from 'react-router';

import { useAuth } from '@/auth/AuthProvider';
import Layout from '@/components/Layout';
import AuthCallback from '@/routes/AuthCallback';
import Episodes from '@/routes/Episodes';
import Join from '@/routes/Join';
import Landing from '@/routes/Landing';
import NotFound from '@/routes/NotFound';
import Play from '@/routes/Play';
import Stats from '@/routes/Stats';
import Pending from '@/components/Pending';
import SettingsPage from '@/routes/SettingsPage';

/**
 * The app is private (ADR 0007) — invite-only registration would be pointless
 * if the game were playable without signing in.
 *
 * Guards on **membership**, not merely on being signed in. Those are different
 * states: anyone with a Google account can get a token, but only a redeemed
 * invite creates an account. Letting an authenticated non-member through sends
 * them into an app where every request 403s, which reads as "the site is
 * broken" instead of "you need an invite".
 *
 * This is convenience, not security: the gate that matters is on the API,
 * since hiding a link does not stop an HTTP request.
 */
function RequireMember({ children }: { children: React.ReactNode }) {
  const { membership: status } = useAuth();
  const location = useLocation();

  // Still checking — redirecting here would bounce a member to /join on every
  // page load, and rendering the app would flash content they may not have.
  // The check costs a round trip, so a slow one gets a word rather than a
  // blank page that reads as broken.
  if (status === 'unknown') return <Pending>Checking your account…</Pending>;

  if (status === 'member') return <>{children}</>;

  if (status === 'unavailable') {
    return (
      <p className="mt-16 text-center text-muted-foreground" role="status">
        Accounts are unavailable right now. Please try again shortly.
      </p>
    );
  }

  // Signed out, or signed in without an invite — /join handles both, and it
  // remembers where they were headed.
  return <Navigate to="/join" replace state={{ from: location.pathname + location.search }} />;
}

export default function App() {
  return (
    <Routes>
      {/* Outside the layout: a bare screen while tokens are exchanged. */}
      <Route path="auth/callback" element={<AuthCallback />} />
      <Route element={<Layout />}>
        {/* Public: the only door in. */}
        <Route path="join" element={<Join />} />
        <Route
          index
          element={
            <RequireMember>
              <Landing />
            </RequireMember>
          }
        />
        <Route
          path="play"
          element={
            <RequireMember>
              <Play />
            </RequireMember>
          }
        />
        <Route
          path="episodes"
          element={
            <RequireMember>
              <Episodes />
            </RequireMember>
          }
        />
        <Route
          path="settings"
          element={
            <RequireMember>
              <SettingsPage />
            </RequireMember>
          }
        />
        <Route
          path="stats"
          element={
            <RequireMember>
              <Stats />
            </RequireMember>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
