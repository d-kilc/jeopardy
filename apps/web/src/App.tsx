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
import SettingsPage from '@/routes/SettingsPage';

/**
 * The app is private (ADR 0007) — invite-only registration would be pointless
 * if the game were playable without signing in.
 *
 * This is convenience, not security: it keeps signed-out visitors out of a UI
 * whose every request would 401 anyway. The gate that actually matters is on
 * the API, since hiding a link does not stop an HTTP request.
 */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  // Still restoring tokens — rendering the redirect here would bounce a
  // signed-in user to /join on every page load.
  if (user === undefined) return null;
  if (user === null) {
    // Remember where they were headed so sign-in can return them there.
    return <Navigate to="/join" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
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
            <RequireAuth>
              <Landing />
            </RequireAuth>
          }
        />
        <Route
          path="play"
          element={
            <RequireAuth>
              <Play />
            </RequireAuth>
          }
        />
        <Route
          path="episodes"
          element={
            <RequireAuth>
              <Episodes />
            </RequireAuth>
          }
        />
        <Route
          path="settings"
          element={
            <RequireAuth>
              <SettingsPage />
            </RequireAuth>
          }
        />
        <Route
          path="stats"
          element={
            <RequireAuth>
              <Stats />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
