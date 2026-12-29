import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-700.css';
import '@fontsource/schoolbell/latin-400.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { Check } from './ui/Check';
import { Safe } from './ui/Safe';
import './ui/style.css';

// The blackboard and posters are drawn with this lettering, so it has to be ready first.
const lettering = document.fonts.load('40px Schoolbell').catch(() => []);
void Promise.race([lettering, new Promise((done) => setTimeout(done, 1500))]).then(() => {
  createRoot(document.getElementById('root')!).render(<Safe>{new URLSearchParams(location.search).has('check') ? <Check /> : <App />}</Safe>);
});
