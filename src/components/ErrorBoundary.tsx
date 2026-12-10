import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportError } from '../utils/errorReporter';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportError(error, { source: 'client' });
    if (import.meta.env.DEV) {
      console.error('Erreur de rendu React', info.componentStack);
    }
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 my-auto">
        <div className="max-w-md w-full bg-white dark:bg-ink-900 border border-ink-100 dark:border-ink-800 rounded-3xl p-6 sm:p-8 shadow-elevated text-center">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h1 className="mt-5 font-display font-bold text-xl text-ink-950 dark:text-white">
            Un imprévu s'est produit
          </h1>
          <p className="mt-2 text-sm text-ink-600 dark:text-ink-300 leading-relaxed">
            L'équipe VitrineExpress a été prévenue automatiquement. Vous pouvez recharger la page
            pour repartir de zéro.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Recharger la page
          </button>
        </div>
      </main>
    );
  }
}
