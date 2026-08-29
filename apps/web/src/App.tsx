import { Route, Routes } from 'react-router';
import Layout from '@/components/Layout';
import Episodes from '@/routes/Episodes';
import Landing from '@/routes/Landing';
import NotFound from '@/routes/NotFound';
import Play from '@/routes/Play';
import Stats from '@/routes/Stats';
import SettingsPage from '@/routes/SettingsPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="play" element={<Play />} />
        <Route path="episodes" element={<Episodes />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="stats" element={<Stats />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
