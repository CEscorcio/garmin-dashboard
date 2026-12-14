import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DataProvider } from './data/store';
import { ParamsProvider } from './lib/range';
import { App } from './App';
import './theme.css';
import './dashboard.css';
import './app.css';

createRoot(document.getElementById('dash-root')!).render(
  <StrictMode>
    <DataProvider>
      <ParamsProvider>
        <App />
      </ParamsProvider>
    </DataProvider>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
