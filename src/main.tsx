import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorReporting } from './utils/errorReporter';
import { LanguageProvider } from './utils/i18n';
import { ThemeProvider } from './utils/theme';
import './index.css';

installErrorReporting();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  });
}

const container = document.getElementById('root')!;
// Remove the static first-paint skeleton before React takes over.
container.replaceChildren();

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <App />
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
