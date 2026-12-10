export interface ErrorEventInput {
  source?: unknown;
  message: unknown;
  stack?: unknown;
  url?: unknown;
  userAgent?: unknown;
  storeId?: unknown;
  release?: unknown;
}

export function sanitizeErrorText(value: unknown, max: number): string | null {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  return text || null;
}

/*
 * Enregistre une erreur dans error_events. Ne lève jamais :
 * le monitoring ne doit pas casser la requête qui le déclenche.
 */
export async function recordErrorEvent(db: any, event: ErrorEventInput): Promise<boolean> {
  const message = sanitizeErrorText(event.message, 500);
  if (!message) return false;
  try {
    await db
      .prepare(`
        INSERT INTO error_events (id, source, message, stack, url, user_agent, store_id, release)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        `err_${crypto.randomUUID().slice(0, 12)}`,
        event.source === 'server' ? 'server' : 'client',
        message,
        sanitizeErrorText(event.stack, 4000),
        sanitizeErrorText(event.url, 300),
        sanitizeErrorText(event.userAgent, 300),
        sanitizeErrorText(event.storeId, 60),
        sanitizeErrorText(event.release, 40),
      )
      .run();
    return true;
  } catch {
    return false;
  }
}
