// Cloudflare Pages Function: GET /api/merchant/referral
// Retourne les statistiques de parrainage du commerçant authentifié.

import {
  getMerchantSessionStore,
  json,
  type SecurityEnv,
} from "../../_lib/security";

type Env = SecurityEnv;

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const db = context.env.DB;
  if (!db) return json({ error: "Base de données non configurée" }, 500);

  const session = await getMerchantSessionStore(db, context.request);
  if (!session.store) {
    return json({ error: "Session expirée, reconnectez-vous" }, 401);
  }

  const store = session.store;
  const referralCode = store.referral_code ? String(store.referral_code).trim() : null;

  if (!referralCode) {
    return json({
      success: true,
      referralCode: null,
      referralsCount: 0,
      creditsDue: 0,
      creditsPaid: 0,
    });
  }

  try {
    const countRow = await db
      .prepare(`SELECT COUNT(*) AS total FROM stores WHERE referred_by_store_id = ?`)
      .bind(store.id)
      .first() as { total?: number } | null;

    const creditsRow = await db
      .prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN status = 'due' THEN amount ELSE 0 END), 0) AS credits_due,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS credits_paid
        FROM referral_credits
        WHERE referrer_store_id = ?
      `)
      .bind(store.id)
      .first() as { credits_due?: number; credits_paid?: number } | null;

    return json({
      success: true,
      referralCode,
      referralsCount: Number(countRow?.total) || 0,
      creditsDue: Number(creditsRow?.credits_due) || 0,
      creditsPaid: Number(creditsRow?.credits_paid) || 0,
    });
  } catch (err: any) {
    return json({ error: err?.message || "Erreur serveur" }, 500);
  }
};
