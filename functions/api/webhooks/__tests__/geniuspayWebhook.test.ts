import { describe, expect, it } from "vitest";
import { onRequestPost } from "../geniuspay";

async function signWebhook(timestamp: string, rawBody: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${rawBody}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function createWebhookMockDb() {
  const state = {
    tx: {
      id: "gptx_wh_1",
      store_id: "store_1",
      plan: "pro",
      months: 12,
      amount: 8000,
      promo_applied: 0,
      provider_reference: "SANDBOX_WH_1",
      status: "pending",
    },
    store: {
      id: "store_1",
      name: "Boutique Test",
      license_key: "LIC-WH-1",
      max_products: 8,
      expires_at: "2027-01-01T00:00:00.000Z",
      referral_discount_eligible: 0,
      referral_discount_used: 0,
      referred_by_code_id: null,
    },
    licensePayments: [] as any[],
  };

  const db = {
    state,
    prepare(sql: string) {
      const norm = sql.replace(/\s+/g, " ").trim();
      return {
        bind(...params: any[]) {
          return {
            async first() {
              if (norm.includes("FROM payment_transactions WHERE provider_reference = ?")) {
                return state.tx.provider_reference === params[0] ? state.tx : null;
              }
              if (norm.includes("FROM payment_transactions WHERE id = ?")) {
                return state.tx.id === params[0] ? state.tx : null;
              }
              if (norm.includes("FROM stores WHERE id = ?")) {
                return state.store.id === params[0] ? state.store : null;
              }
              return null;
            },
            async run() {
              if (norm.startsWith("UPDATE payment_transactions SET status = 'paid'")) {
                if (state.tx.status === "paid") return { meta: { changes: 0 } };
                state.tx.status = "paid";
                return { meta: { changes: 1 } };
              }
              if (norm.startsWith("UPDATE payment_transactions SET status = ?")) {
                if (state.tx.status === "pending") {
                  state.tx.status = params[0];
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              if (norm.startsWith("UPDATE stores SET max_products = ?")) {
                state.store.max_products = params[0];
                state.store.expires_at = params[1];
                return { meta: { changes: 1 } };
              }
              if (norm.startsWith("INSERT INTO license_payments")) {
                state.licensePayments.push({ id: params[0], amount: params[5], plan: params[3] });
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            },
          };
        },
      };
    },
  };

  return db;
}

describe("GeniusPay Webhook Endpoint: /api/webhooks/geniuspay", () => {
  const SECRET = "whsec_unit_test_secret";

  it("rejects invalid signature with 401", async () => {
    const db = createWebhookMockDb();
    const rawBody = JSON.stringify({ event: "payment.success", data: { reference: "SANDBOX_WH_1" } });
    const req = new Request("https://vitrine-express.pages.dev/api/webhooks/geniuspay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Signature": "deadbeef",
        "X-Webhook-Timestamp": String(Math.floor(Date.now() / 1000)),
      },
      body: rawBody,
    });
    const res = await onRequestPost({ request: req, env: { DB: db, GENIUSPAY_WEBHOOK_SECRET: SECRET } });
    expect(res.status).toBe(401);
  });

  it("acknowledges webhook.test events", async () => {
    const db = createWebhookMockDb();
    const rawBody = JSON.stringify({ event: "webhook.test", data: {} });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await signWebhook(ts, rawBody, SECRET);
    const req = new Request("https://vitrine-express.pages.dev/api/webhooks/geniuspay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Signature": sig,
        "X-Webhook-Timestamp": ts,
      },
      body: rawBody,
    });
    const res = await onRequestPost({ request: req, env: { DB: db, GENIUSPAY_WEBHOOK_SECRET: SECRET } });
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.ok).toBe(true);
    expect(body.event).toBe("webhook.test");
  });

  it("activates store plan on payment.success", async () => {
    const db = createWebhookMockDb();
    const rawBody = JSON.stringify({
      event: "payment.success",
      data: { reference: "SANDBOX_WH_1", status: "completed" },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await signWebhook(ts, rawBody, SECRET);
    const req = new Request("https://vitrine-express.pages.dev/api/webhooks/geniuspay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Signature": sig,
        "X-Webhook-Timestamp": ts,
      },
      body: rawBody,
    });
    const res = await onRequestPost({ request: req, env: { DB: db, GENIUSPAY_WEBHOOK_SECRET: SECRET } });
    expect(res.status).toBe(200);
    expect(db.state.tx.status).toBe("paid");
    expect(db.state.store.max_products).toBe(30);
    expect(db.state.licensePayments).toHaveLength(1);
  });

  it("marks pending transaction as failed on payment.failed", async () => {
    const db = createWebhookMockDb();
    const rawBody = JSON.stringify({
      event: "payment.failed",
      data: { reference: "SANDBOX_WH_1", status: "failed" },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await signWebhook(ts, rawBody, SECRET);
    const req = new Request("https://vitrine-express.pages.dev/api/webhooks/geniuspay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Signature": sig,
        "X-Webhook-Timestamp": ts,
      },
      body: rawBody,
    });
    const res = await onRequestPost({ request: req, env: { DB: db, GENIUSPAY_WEBHOOK_SECRET: SECRET } });
    expect(res.status).toBe(200);
    expect(db.state.tx.status).toBe("failed");
    expect(db.state.store.max_products).toBe(8);
  });
});
