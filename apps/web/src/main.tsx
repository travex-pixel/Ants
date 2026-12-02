import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/app.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';

if (new URLSearchParams(location.search).has('selftest')) {
  // Cross-runtime determinism check: the same run as the engine's golden test, in this browser.
  import('@anthill/engine').then(({ createEngine }) => {
    const e = createEngine(20261202, { workers: 300 });
    e.step(5000);
    (window as unknown as { __selftest: number }).__selftest = e.hash();
  });
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}
