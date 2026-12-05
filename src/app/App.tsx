import { HashRouter, Route, Routes } from 'react-router';
import { Home } from './Home';

// Hash routes: GitHub Pages has no SPA fallback, so a refresh on a deep path would 404.
export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </HashRouter>
  );
}
