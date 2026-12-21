import { addMonths, normalizePlan, PLANS, type PlanId } from "./plans";
import { referralCommission } from "./referral";

export const GENIUSPAY_BASE_URL = "https://geniuspay.ci/api/v1/merchant";

export interface GeniusPayCreatePaymentParams {
  publicKey: string;
  secretKey: string;
  amount: number;
  currency?: string;
  description: string;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    country?: string;
  };
  successUrl?: string;
  errorUrl?: string;
  paymentMethod?: string;
  mmoProvider?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface GeniusPayCreatePaymentResult {
  id: string;
  reference: string;
  checkoutUrl: string;
  environment?: string;
  raw: any;
}

export async function createGeniusPayPayment(
  params: GeniusPayCreatePaymentParams,
): Promise<GeniusPayCreatePaymentResult> {
  const response = await fetch(`${GENIUSPAY_BASE_URL}/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "X-API-Key": params.publicKey,
      "X-API-Secret": params.secretKey,
    },
    body: JSON.stringify({
      amount: params.amount,
      currency: params.currency || "XOF",
      description: params.description.slice(0, 500),
      customer: params.customer,
      success_url: params.successUrl,
      error_url: params.errorUrl,
      ...(params.paymentMethod ? { payment_method: params.paymentMethod } : {}),
      ...(params.mmoProvider ? { mmo_provider: params.mmoProvider } : {}),
      metadata: params.metadata,
    }),
  });

  const payload: any = await response.json().catch(() => null);
  if (!response.ok || !payload?.success || !payload?.data) {
    const message =
      payload?.message ||
      payload?.detail ||
      payload?.error ||
      `Erreur GeniusPay (${response.status})`;
    throw new Error(message);
  }

  const data = payload.data;
  const checkoutUrl = String(data.checkout_url || data.payment_url || "").trim();
  if (!checkoutUrl) {
    throw new Error("URL de paiement GeniusPay manquante dans la réponse");
  }

  return {
    id: String(data.id ?? ""),
    reference: String(data.reference ?? ""),
    checkoutUrl,
    environment: data.environment ? String(data.environment) : undefined,
    raw: data,
  };
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyGeniusPayWebhookSignature(params: {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  secret: string;
  nowSeconds?: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const sig = String(params.signature ?? "").trim().toLowerCase();
  const ts = String(params.timestamp ?? "").trim();
  if (!sig || !ts) {
    return { ok: false, reason: "En-têtes de signature manquants" };
  }

  const tsNum = Number(ts);
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > 300) {
    return { ok: false, reason: "Timestamp expiré ou invalide" };
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(params.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signedRaw = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${ts}.${params.rawBody}`),
  );
  if (timingSafeEqualHex(toHex(signedRaw), sig)) {
    return { ok: true };
  }

  return { ok: false, reason: "Signature invalide" };
}

export function computeExtendedExpiry(currentExpiresAt: string | null | undefined, months: number): string {
  const now = new Date();
  const parsed = currentExpiresAt ? new Date(currentExpiresAt) : null;
  const baseDate = parsed && !Number.isNaN(parsed.getTime()) && parsed > now ? parsed : now;
  return addMonths(baseDate, months).toISOString();
}

export async function applyPaidTransaction(
  db: any,
  tx: {
    id: string;
    store_id: string;
    plan: string;
    months: number;
    amount: number;
    promo_applied: number;
    provider_reference?: string | null;
    status: string;
  },
): Promise<{ alreadyProcessed: boolean; newExpiresAt?: string; newMaxProducts?: number }> {
  if (tx.status === "paid") {
    return { alreadyProcessed: true };
  }

  const nowIso = new Date().toISOString();
  const markResult = await db
    .prepare(
      `UPDATE payment_transactions
       SET status = 'paid', paid_at = ?, updated_at = ?
       WHERE id = ? AND status != 'paid'`,
    )
    .bind(nowIso, nowIso, tx.id)
    .run();

  if (markResult?.meta?.changes === 0) {
    return { alreadyProcessed: true };
  }

  const store = await db
    .prepare(`SELECT * FROM stores WHERE id = ?`)
    .bind(tx.store_id)
    .first();
  if (!store) {
    throw new Error(`Boutique introuvable (${tx.store_id})`);
  }

  const plan: PlanId = normalizePlan(tx.plan);
  const planMaxProducts = PLANS[plan].maxProducts;
  const currentMax = Number(store.max_products) || 0;
  const newMaxProducts = Math.max(currentMax, planMaxProducts);
  const newExpiresAt = computeExtendedExpiry(store.expires_at, Number(tx.months) || 12);

  await db
    .prepare(
      `UPDATE stores
       SET max_products = ?,
           expires_at = ?,
           trial_ends_at = NULL,
           referral_discount_used = CASE WHEN ? = 1 THEN 1 ELSE referral_discount_used END,
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(newMaxProducts, newExpiresAt, tx.promo_applied ? 1 : 0, nowIso, store.id)
    .run();

  const licensePaymentId = `pay_${crypto.randomUUID().slice(0, 8)}`;
  const note = `Paiement GeniusPay (${tx.provider_reference || tx.id})`;
  await db
    .prepare(
      `INSERT INTO license_payments (id, store_id, license_key, plan, months, amount, status, note)
       VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)`,
    )
    .bind(
      licensePaymentId,
      store.id,
      store.license_key,
      plan,
      Number(tx.months) || 12,
      Number(tx.amount) || 0,
      note,
    )
    .run();

  // Créditer le partenaire parrain s'il y en a un et qu'il n'a pas encore été crédité
  const codeId = String(store.referred_by_code_id ?? "").trim();
  if (codeId && Number(tx.amount) > 0) {
    const alreadyCredited = await db
      .prepare(`SELECT id FROM referral_credits WHERE referred_store_id = ? LIMIT 1`)
      .bind(store.id)
      .first();
    if (!alreadyCredited) {
      const codeRow = await db
        .prepare(
          `SELECT id AS code_id, partner_id, commission_rate_pct
           FROM referral_codes WHERE id = ?`,
        )
        .bind(codeId)
        .first();
      if (codeRow) {
        const ratePct = Number(codeRow.commission_rate_pct) || 0;
        const commission = referralCommission(Number(tx.amount), ratePct);
        if (commission > 0) {
          const creditId = `refc_${crypto.randomUUID().slice(0, 8)}`;
          await db
            .prepare(
              `INSERT INTO referral_credits (
                 id, code_id, partner_id, referred_store_id, referrer_store_id, payment_id,
                 amount, commission_rate_pct, status, note
               ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 'due', ?)`,
            )
            .bind(
              creditId,
              codeRow.code_id,
              codeRow.partner_id,
              store.id,
              licensePaymentId,
              commission,
              ratePct,
              `Commission ${ratePct}% sur paiement en ligne de ${store.name} (${tx.amount} FCFA)`,
            )
            .run();
        }
      }
    }
  }

  return { alreadyProcessed: false, newExpiresAt, newMaxProducts };
}
