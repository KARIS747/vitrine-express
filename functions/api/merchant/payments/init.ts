// Cloudflare Pages Function: POST /api/merchant/payments/init
// Initie un paiement d'abonnement GeniusPay pour la boutique authentifiée.

import { createGeniusPayPayment } from "../../../_lib/geniuspay";
import { clampMonths, normalizePlan, PLANS, proratedPrice } from "../../../_lib/plans";
import { authenticateMerchant, json, type SecurityEnv } from "../../../_lib/security";

export const onRequestPost = async (context: { request: Request; env: SecurityEnv }) => {
  const auth = await authenticateMerchant(context.env.DB, {
    pepper: context.env.PIN_PEPPER ?? "",
    request: context.request,
  });
  if (auth.response || !auth.store) {
    return auth.response ?? json({ error: "Authentification requise" }, 401);
  }

  const { store } = auth;
  const db = context.env.DB;
  const publicKey = String(context.env.GENIUSPAY_PUBLIC_KEY ?? "").trim();
  const secretKey = String(context.env.GENIUSPAY_SECRET_KEY ?? "").trim();

  if (!publicKey || !secretKey) {
    return json(
      { error: "Le paiement en ligne GeniusPay n'est pas encore configuré sur ce serveur." },
      503,
    );
  }

  let body: any = {};
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "Corps JSON invalide" }, 400);
  }

  const plan = normalizePlan(body?.plan);
  if (plan === "decouverte") {
    return json({ error: "Veuillez choisir le Plan Pro ou le Plan Premium." }, 400);
  }

  const months = clampMonths(body?.months ?? 12);
  const promoApplied =
    Number(store.referral_discount_eligible) === 1 && Number(store.referral_discount_used) === 0;
  const amount = proratedPrice(plan, months, promoApplied);

  if (amount < 200) {
    return json({ error: "Montant invalide pour un paiement en ligne." }, 400);
  }

  const txId = `gptx_${crypto.randomUUID().slice(0, 8)}`;
  const origin = new URL(context.request.url).origin;
  const successUrl = `${origin}/merchant?payment=success&tx=${encodeURIComponent(txId)}`;
  const errorUrl = `${origin}/merchant?payment=error&tx=${encodeURIComponent(txId)}`;
  const nowIso = new Date().toISOString();

  try {
    await db
      .prepare(
        `INSERT INTO payment_transactions (
           id, store_id, plan, months, amount, currency, provider, status, promo_applied, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'XOF', 'geniuspay', 'pending', ?, ?, ?)`,
      )
      .bind(txId, store.id, plan, months, amount, promoApplied ? 1 : 0, nowIso, nowIso)
      .run();

    const requestedEmail = String((body as any)?.email ?? "").trim().slice(0, 120);
  const customerEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)
    ? requestedEmail
    : store.contact_email || undefined;

  const gp = await createGeniusPayPayment({
      publicKey,
      secretKey,
      amount,
      currency: "XOF",
      description: `Abonnement VitrineExpress — Plan ${PLANS[plan].label} (${months} mois) — ${store.name}`,
      customer: {
        name: store.name,
        email: customerEmail,
        phone: store.whatsapp_number ? `+${String(store.whatsapp_number).replace(/^\+/, "")}` : undefined,
        country: "CM",
      },
      successUrl,
      errorUrl,
      metadata: {
        tx_id: txId,
        store_id: store.id,
        store_slug: store.slug,
        plan,
        months,
      },
    });

    await db
      .prepare(
        `UPDATE payment_transactions
         SET provider_reference = ?, provider_payment_id = ?, checkout_url = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(gp.reference || null, gp.id || null, gp.checkoutUrl, new Date().toISOString(), txId)
      .run();

    return json({
      success: true,
      transactionId: txId,
      reference: gp.reference,
      checkoutUrl: gp.checkoutUrl,
      amount,
      currency: "XOF",
      plan,
      months,
      promoApplied,
    });
  } catch (err: any) {
    await db
      .prepare(`UPDATE payment_transactions SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(new Date().toISOString(), txId)
      .run()
      .catch(() => {});
    return json({ error: err?.message || "Impossible d'initier le paiement GeniusPay" }, 502);
  }
};
