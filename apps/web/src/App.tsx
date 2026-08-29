import { Route, Routes } from 'react-router';
import Layout from '@/components/Layout';
import Landing from '@/routes/Landing';
import NotFound from '@/routes/NotFound';
import Play from '@/routes/Play';
import SettingsPage from '@/routes/SettingsPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="play" element={<Play />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
