// Cloudflare Pages Function: GET /api/merchant/payments/[id]
// Vérifie le statut d'une transaction de paiement pour la boutique authentifiée.

import { authenticateMerchant, json, type SecurityEnv } from "../../../_lib/security";

export const onRequestGet = async (context: {
  request: Request;
  env: SecurityEnv;
  params: { id?: string };
}) => {
  const auth = await authenticateMerchant(context.env.DB, {
    pepper: context.env.PIN_PEPPER ?? "",
    request: context.request,
  });
  if (auth.response || !auth.store) {
    return auth.response ?? json({ error: "Authentification requise" }, 401);
  }

  const txId = String(context.params?.id ?? "").trim();
  if (!txId) {
    return json({ error: "Identifiant de transaction manquant" }, 400);
  }

  const tx = await context.env.DB
    .prepare(
      `SELECT id, store_id, plan, months, amount, currency, provider, provider_reference, status, promo_applied, paid_at, created_at
       FROM payment_transactions
       WHERE id = ? AND store_id = ?
       LIMIT 1`,
    )
    .bind(txId, auth.store.id)
    .first();

  if (!tx) {
    return json({ error: "Transaction introuvable" }, 404);
  }

  return json({ success: true, transaction: tx });
};
