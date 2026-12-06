import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { JamScreen, LearnScreen, PracticeScreen, ProfileScreen } from '../features';
import { AppShell } from './AppShell';
import { DevFretboard } from './DevFretboard';
import { DevUi } from './DevUi';

// Hash routes: GitHub Pages has no SPA fallback, so a refresh on a deep path would 404.
export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/learn" element={<LearnScreen />} />
          <Route path="/practice" element={<PracticeScreen />} />
          <Route path="/jam" element={<JamScreen />} />
          <Route path="/profile" element={<ProfileScreen />} />
        </Route>
        <Route path="/dev/ui" element={<DevUi />} />
        <Route path="/dev/fretboard" element={<DevFretboard />} />
        <Route path="*" element={<Navigate to="/learn" replace />} />
      </Routes>
    </HashRouter>
  );
}
