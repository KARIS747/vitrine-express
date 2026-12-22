import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorReporting } from './utils/errorReporter';
import posthog from 'posthog-js';
import { PostHogProvider } from '@posthog/react';
import { LanguageProvider } from './utils/i18n';
import { ThemeProvider } from './utils/theme';
import './index.css';

installErrorReporting();

const posthogToken = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN as string | undefined;
const posthogHost = import.meta.env.VITE_POSTHOG_HOST as string | undefined;

if (posthogToken) {
  posthog.init(posthogToken, {
    api_host: posthogHost,
    defaults: '2026-08-30',
  });
} else if (import.meta.env.DEV) {
  // Ne jamais casser l'application : on signale fort en dev, no-op en production.
  console.error(
    'VITE_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_POSTHOG_PROJECT_TOKEN is configured',
  );
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  });
}

const container = document.getElementById('root')!;
// Remove the static first-paint skeleton before React takes over.
container.replaceChildren();

const app = (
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

ReactDOM.createRoot(container).render(
  posthogToken ? <PostHogProvider client={posthog}>{app}</PostHogProvider> : app,
);
