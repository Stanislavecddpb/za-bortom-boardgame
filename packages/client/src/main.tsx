import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Embed mode for Zarya Boardgames platform iframe (?embed=1)
const params = new URLSearchParams(window.location.search);
if (params.get('embed') === '1') {
  document.documentElement.classList.add('embed');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
