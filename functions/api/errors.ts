// Cloudflare Pages Function: POST /api/errors
// Remontée des erreurs client (et serveur) dans D1, limitée par IP.

import {
  clientIp,
  json,
  limiterKeys,
  rateLimitResponse,
  rateLimitState,
  recordFailure,
  verifySameOrigin,
} from '../_lib/security';
import { recordErrorEvent } from '../_lib/errors';

interface Env {
  DB: any;
}

const ERROR_RATE_LIMIT = { maxFailures: 30, windowSeconds: 3600, blockSeconds: 3600 };

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const originDenial = verifySameOrigin(context.request);
  if (originDenial) return originDenial;

  const db = context.env.DB;
  if (!db) return json({ error: 'Base de données non configurée' }, 500);

  const [ipKey] = await limiterKeys('errors:ip', [clientIp(context.request)]);
  const state = await rateLimitState(db, ipKey);
  if (state.blocked) return rateLimitResponse(state.retryAfter);

  let body: any;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: 'Requête invalide' }, 400);
  }

  const recorded = await recordErrorEvent(db, {
    source: body?.source,
    message: body?.message,
    stack: body?.stack,
    url: body?.url,
    userAgent: body?.userAgent ?? context.request.headers.get('user-agent'),
    storeId: body?.storeId,
    release: body?.release,
  });

  await recordFailure(db, ipKey, ERROR_RATE_LIMIT);

  return json({ success: true, recorded });
};
