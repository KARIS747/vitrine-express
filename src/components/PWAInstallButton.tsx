import React, { useEffect, useState } from 'react';
import { Download, Share2, Smartphone, X } from 'lucide-react';
import { toast } from 'sonner';

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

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
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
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

    toast.info('Utilisez le menu du navigateur pour installer VitrineExpress.');
  };

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstall()}
        aria-label="Installer VitrineExpress"
        title="Installer VitrineExpress"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 text-ink-500 transition-colors hover:border-brand-500 hover:text-brand-700 dark:border-ink-700 dark:text-ink-300 dark:hover:border-brand-500 dark:hover:text-brand-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 cursor-pointer"
      >
        <Download className="h-4 w-4" />
      </button>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            aria-label="Fermer"
            className="absolute inset-0 cursor-default bg-ink-950/60"
            onClick={() => setShowIosGuide(false)}
          />
          <div className="relative w-full max-w-sm rounded-3xl border border-ink-100 bg-white p-6 text-center shadow-elevated">
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              aria-label="Fermer"
              className="absolute right-4 top-4 rounded-md p-1 text-ink-400 hover:text-ink-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <Smartphone className="h-6 w-6" />
            </div>
            <h3 className="font-display text-base font-bold text-ink-950">Installer sur iPhone</h3>
            <p className="mt-2 text-xs leading-relaxed text-ink-600">
              1. Appuyez sur <strong>Partager</strong> <Share2 className="inline h-3.5 w-3.5 -translate-y-0.5" /> en bas de Safari.<br />
              2. Choisissez <strong>« Sur l’écran d’accueil »</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-5 w-full rounded-xl bg-ink-950 py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
