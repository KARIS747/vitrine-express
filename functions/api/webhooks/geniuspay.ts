// Cloudflare Pages Function: POST /api/webhooks/geniuspay
// Reçoit et vérifie les notifications webhook de GeniusPay.

import { applyPaidTransaction, verifyGeniusPayWebhookSignature } from "../../_lib/geniuspay";
import { json, type SecurityEnv } from "../../_lib/security";

export const onRequestPost = async (context: { request: Request; env: SecurityEnv }) => {
  const secret = String(context.env.GENIUSPAY_WEBHOOK_SECRET ?? "").trim();
  if (!secret) {
    return json({ error: "Webhook secret non configuré" }, 503);
  }

  const rawBody = await context.request.text();
  const signature = context.request.headers.get("X-Webhook-Signature");
  const timestamp = context.request.headers.get("X-Webhook-Timestamp");

  const verification = await verifyGeniusPayWebhookSignature({
    rawBody,
    signature,
    timestamp,
    secret,
  });

  if (!verification.ok) {
    return json({ error: verification.reason || "Signature invalide" }, 401);
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Payload JSON invalide" }, 400);
  }

  const event = String(
    payload?.event || context.request.headers.get("X-Webhook-Event") || "",
  ).trim();

  if (event === "webhook.test") {
    return json({ ok: true, event: "webhook.test" });
  }

  const data = payload?.data ?? {};
  const reference = String(data?.reference ?? "").trim();
  const txIdFromMeta = String(data?.metadata?.tx_id ?? "").trim();

  const db = context.env.DB;
  let tx: any = null;
  if (reference) {
    tx = await db
      .prepare(`SELECT * FROM payment_transactions WHERE provider_reference = ? LIMIT 1`)
      .bind(reference)
      .first();
  }
  if (!tx && txIdFromMeta) {
    tx = await db
      .prepare(`SELECT * FROM payment_transactions WHERE id = ? LIMIT 1`)
      .bind(txIdFromMeta)
      .first();
  }

  if (!tx) {
    return json({ ok: true, ignored: true, reason: "Transaction inconnue" });
  }

  if (event === "payment.success" || data?.status === "completed") {
    const result = await applyPaidTransaction(db, tx);
    return json({ ok: true, event, ...result });
  }

  const statusMap: Record<string, string> = {
    "payment.failed": "failed",
    "payment.cancelled": "cancelled",
    "payment.expired": "expired",
  };
  const nextStatus = statusMap[event];
  if (nextStatus && tx.status === "pending") {
    await db
      .prepare(
        `UPDATE payment_transactions SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'`,
      )
      .bind(nextStatus, new Date().toISOString(), tx.id)
      .run();
  }

  return json({ ok: true, event });
};
