import { Route, Routes } from 'react-router';
import Layout from '@/components/Layout';
import AuthCallback from '@/routes/AuthCallback';
import Episodes from '@/routes/Episodes';
import Join from '@/routes/Join';
import Landing from '@/routes/Landing';
import NotFound from '@/routes/NotFound';
import Play from '@/routes/Play';
import Stats from '@/routes/Stats';
import SettingsPage from '@/routes/SettingsPage';

export default function App() {
  return (
    <Routes>
      {/* Outside the layout: a bare screen while tokens are exchanged. */}
      <Route path="auth/callback" element={<AuthCallback />} />
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="play" element={<Play />} />
        <Route path="episodes" element={<Episodes />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="stats" element={<Stats />} />
        <Route path="join" element={<Join />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
