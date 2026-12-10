const MAX_REPORTS_PER_SESSION = 8;
const seen = new Set<string>();
let sent = 0;

interface ReportContext {
  source?: string;
  storeId?: string | null;
}

function shouldSend(key: string): boolean {
  if (sent >= MAX_REPORTS_PER_SESSION || seen.has(key)) return false;
  seen.add(key);
  sent += 1;
  return true;
}

/*
 * Remonte une erreur à /api/errors sans jamais bloquer l'interface.
 * Dédupliqué par message + page, limité à quelques envois par session.
 */
export function reportError(error: unknown, context: ReportContext = {}): void {
  try {
    if (typeof window === 'undefined') return;
    const normalized = error instanceof Error ? error : new Error(String(error));
    const key = `${normalized.message}|${window.location.pathname}`;
    if (!shouldSend(key)) return;

    const payload = JSON.stringify({
      source: context.source ?? 'client',
      message: normalized.message || 'Erreur inconnue',
      stack: normalized.stack,
      url: window.location.href,
      userAgent: navigator.userAgent,
      storeId: context.storeId ?? undefined,
    });

    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/errors', new Blob([payload], { type: 'application/json' }));
    } else {
      void fetch('/api/errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Le monitoring ne doit jamais casser l'application.
  }
}

export function installErrorReporting(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (event) => {
    if (event.error) {
      reportError(event.error);
    } else {
      reportError(new Error(event.message || 'Erreur de chargement'), { source: 'client' });
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportError(event.reason);
  });
}
