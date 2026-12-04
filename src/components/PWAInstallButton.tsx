import React, { useEffect, useState } from 'react';
import { Download, Share2, Smartphone, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../utils/i18n';

const HINT_DISMISSED_KEY = 'vitrine_pwa_hint_dismissed';

export const PWAInstallButton: React.FC = () => {
  const { language } = useLanguage();
  const isFr = language === 'fr';

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [showHint, setShowHint] = useState(() => {
    try {
      return typeof window !== 'undefined' && sessionStorage.getItem(HINT_DISMISSED_KEY) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsInstalled(isStandalone);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setIsInstalled(false);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowHint(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const dismissHint = (event?: React.MouseEvent) => {
    event?.stopPropagation();
    setShowHint(false);
    try {
      sessionStorage.setItem(HINT_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleInstall = async () => {
    dismissHint();

    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return;
    }

    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    if (isIos) {
      setShowIosGuide(true);
      return;
    }

    toast.info(
      isFr
        ? 'Utilisez le menu du navigateur pour installer VitrineExpress.'
        : 'Use your browser menu to install VitrineExpress.',
    );
  };

  if (isInstalled) return null;

  const label = isFr ? 'Installer l’app ici' : 'Install app here';

  return (
    <>
      <div className="relative inline-flex items-center">
        <button
          type="button"
          onClick={() => void handleInstall()}
          aria-label={isFr ? 'Installer VitrineExpress' : 'Install VitrineExpress'}
          title={label}
          className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-500/50 bg-brand-50/70 text-brand-700 transition-colors hover:border-brand-600 hover:bg-brand-100 dark:border-brand-500/40 dark:bg-brand-950/50 dark:text-brand-300 dark:hover:border-brand-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          {showHint && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex h-2.5 w-2.5"
            >
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-500 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-600" />
            </span>
          )}
        </button>

        {showHint && (
          <div
            role="status"
            className="absolute right-0 top-full z-40 mt-2.5 flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-ink-950 px-3 py-1.5 text-[11px] font-semibold text-white shadow-elevated ring-1 ring-white/10 dark:bg-brand-600 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
          >
            {/* Flèche vers le bouton */}
            <span
              aria-hidden="true"
              className="absolute -top-1 right-3 h-2 w-2 rotate-45 bg-ink-950 dark:bg-brand-600 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
            />
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="relative cursor-pointer hover:underline"
            >
              {label}
            </button>
            <button
              type="button"
              onClick={dismissHint}
              aria-label={isFr ? 'Fermer l’indication' : 'Dismiss hint'}
              className="relative ml-0.5 rounded p-0.5 text-white/70 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            aria-label="Fermer"
            className="absolute inset-0 cursor-default bg-ink-950/60"
            onClick={() => setShowIosGuide(false)}
          />
          <div className="relative w-full max-w-sm rounded-3xl border border-ink-100 bg-white p-6 text-center shadow-elevated dark:border-ink-800 dark:bg-ink-900">
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              aria-label="Fermer"
              className="absolute right-4 top-4 rounded-md p-1 text-ink-400 hover:text-ink-800 dark:hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              <Smartphone className="h-6 w-6" />
            </div>
            <h3 className="font-display text-base font-bold text-ink-950 dark:text-white">
              {isFr ? 'Installer sur iPhone' : 'Install on iPhone'}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-ink-600 dark:text-ink-300">
              {isFr ? (
                <>
                  1. Appuyez sur <strong>Partager</strong> <Share2 className="inline h-3.5 w-3.5 -translate-y-0.5" /> en bas de Safari.<br />
                  2. Choisissez <strong>« Sur l’écran d’accueil »</strong>.
                </>
              ) : (
                <>
                  1. Tap <strong>Share</strong> <Share2 className="inline h-3.5 w-3.5 -translate-y-0.5" /> at the bottom of Safari.<br />
                  2. Choose <strong>"Add to Home Screen"</strong>.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-5 w-full rounded-xl bg-ink-950 py-2.5 text-xs font-semibold text-white dark:bg-white dark:text-ink-950 cursor-pointer"
            >
              {isFr ? 'Compris' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
