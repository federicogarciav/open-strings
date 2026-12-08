import { Suspense, lazy, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { AudioProvider } from '../audio';
import {
  LearnScreen,
  PracticeRoute,
  PracticeScreen,
  ProfileScreen,
  ReviewRoute,
} from '../features';
import { LessonRoute } from '../lesson';
import { useSettingsStore } from '../storage';
import { MotionProvider } from '../ui';
import { AppShell } from './AppShell';
import { DevAudio } from './DevAudio';
import { DevDiagrams } from './DevDiagrams';
import { DevFretboard } from './DevFretboard';
import { DevQuiz } from './DevQuiz';
import { DevUi } from './DevUi';
import { HydrationGate } from './HydrationGate';
import { JamFailed } from './JamFailed';

// Its own chunk, fetched when the Jam tab first opens (docs/PLAN.md F15.3).
const JamScreen = lazy(() =>
  import('../features/jam/JamScreen')
    .then((m) => ({ default: m.JamScreen }))
    .catch(() => ({ default: JamFailed })),
);

/** Hands the saved settings to the parts of the app that read them through context. */
function SettingsProviders({ children }: { children: ReactNode }) {
  const { sound, guitarSound, volume, reduceMotion } = useSettingsStore((s) => s.settings);
  return (
    // Off means "follow the phone", so a phone set to reduce motion still gets it.
    <MotionProvider reduceMotion={reduceMotion || undefined}>
      <AudioProvider sound={sound} voice={guitarSound} volume={volume}>
        {children}
      </AudioProvider>
    </MotionProvider>
  );
}

// Hash routes: GitHub Pages has no SPA fallback, so a refresh on a deep path would 404.
export function App() {
  return (
    <HydrationGate>
      <SettingsProviders>
        <HashRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/learn" element={<LearnScreen />} />
              <Route path="/practice" element={<PracticeScreen />} />
              <Route
                path="/jam"
                element={
                  <Suspense>
                    <JamScreen />
                  </Suspense>
                }
              />
              <Route path="/profile" element={<ProfileScreen />} />
            </Route>
            <Route path="/lesson/:lessonId" element={<LessonRoute />} />
            <Route path="/practice/:drillId/:level" element={<PracticeRoute />} />
            <Route path="/review" element={<ReviewRoute />} />
            <Route path="/dev/ui" element={<DevUi />} />
            <Route path="/dev/fretboard" element={<DevFretboard />} />
            <Route path="/dev/audio" element={<DevAudio />} />
            <Route path="/dev/quiz" element={<DevQuiz />} />
            <Route path="/dev/diagrams" element={<DevDiagrams />} />
            <Route path="*" element={<Navigate to="/learn" replace />} />
          </Routes>
        </HashRouter>
      </SettingsProviders>
    </HydrationGate>
  );
}
