import { describe, expect, it } from "vitest";
import {
  applyPaidTransaction,
  computeExtendedExpiry,
  verifyGeniusPayWebhookSignature,
} from "../geniuspay";

async function signPayload(timestamp: string, rawBody: string, secret: string): Promise<string> {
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

describe("GeniusPay helpers", () => {
  describe("verifyGeniusPayWebhookSignature", () => {
    const secret = "whsec_test_123456";
    const rawBody = JSON.stringify({ event: "payment.success", data: { reference: "MTX-123" } });

    it("accepts a valid HMAC-SHA256 signature within 5 minutes", async () => {
      const nowSec = 1735587600;
      const ts = String(nowSec);
      const signature = await signPayload(ts, rawBody, secret);

      const result = await verifyGeniusPayWebhookSignature({
        rawBody,
        signature,
        timestamp: ts,
        secret,
        nowSeconds: nowSec + 30,
      });
      expect(result.ok).toBe(true);
    });

    it("rejects an invalid signature", async () => {
      const nowSec = 1735587600;
      const result = await verifyGeniusPayWebhookSignature({
        rawBody,
        signature: "0".repeat(64),
        timestamp: String(nowSec),
        secret,
        nowSeconds: nowSec,
      });
      expect(result.ok).toBe(false);
    });

    it("rejects an expired timestamp (> 300s)", async () => {
      const nowSec = 1735587600;
      const ts = String(nowSec - 301);
      const signature = await signPayload(ts, rawBody, secret);

      const result = await verifyGeniusPayWebhookSignature({
        rawBody,
        signature,
        timestamp: ts,
        secret,
        nowSeconds: nowSec,
      });
      expect(result.ok).toBe(false);
    });
  });

  describe("computeExtendedExpiry", () => {
    it("extends from current expires_at when it is in the future", () => {
      const future = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      const extended = new Date(computeExtendedExpiry(future.toISOString(), 12));
      expect(extended.getUTCFullYear()).toBe(future.getUTCFullYear() + 1);
    });

    it("extends from now when current expires_at is already expired", () => {
      const past = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const now = new Date();
      const extended = new Date(computeExtendedExpiry(past.toISOString(), 12));
      expect(extended.getTime()).toBeGreaterThan(now.getTime() + 300 * 24 * 60 * 60 * 1000);
    });
  });

  describe("applyPaidTransaction", () => {
    it("updates store quota, extends expiry, consumes referral discount, and is idempotent", async () => {
      const futureExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const state = {
        tx: {
          id: "gptx_111",
          store_id: "store_1",
          plan: "pro",
          months: 12,
          amount: 5000,
          promo_applied: 1,
          provider_reference: "MTX-999",
          status: "pending",
        },
        store: {
          id: "store_1",
          name: "Ma Boutique",
          license_key: "LIC-1",
          max_products: 8,
          expires_at: futureExpiry,
          referral_discount_eligible: 1,
          referral_discount_used: 0,
          referred_by_code_id: null,
        },
        licensePayments: [] as any[],
      };

      const mockDb = {
        prepare(sql: string) {
          return {
            bind(...params: any[]) {
              return {
                async run() {
                  if (sql.includes("UPDATE payment_transactions")) {
                    if (state.tx.status === "paid") return { meta: { changes: 0 } };
                    state.tx.status = "paid";
                    return { meta: { changes: 1 } };
                  }
                  if (sql.includes("UPDATE stores")) {
                    state.store.max_products = params[0];
                    state.store.expires_at = params[1];
                    if (params[2] === 1) state.store.referral_discount_used = 1;
                    return { meta: { changes: 1 } };
                  }
                  if (sql.includes("INSERT INTO license_payments")) {
                    state.licensePayments.push({ id: params[0], amount: params[5], plan: params[3] });
                    return { meta: { changes: 1 } };
                  }
                  return { meta: { changes: 0 } };
                },
                async first() {
                  if (sql.includes("FROM stores WHERE id = ?")) return state.store;
                  return null;
                },
              };
            },
          };
        },
      };

      const first = await applyPaidTransaction(mockDb, state.tx);
      expect(first.alreadyProcessed).toBe(false);
      expect(first.newMaxProducts).toBe(30);
      expect(state.store.max_products).toBe(30);
      expect(state.store.referral_discount_used).toBe(1);
      expect(state.licensePayments).toHaveLength(1);
      expect(state.licensePayments[0].amount).toBe(5000);

      // Re-running with the same transaction (idempotency)
      const second = await applyPaidTransaction(mockDb, state.tx);
      expect(second.alreadyProcessed).toBe(true);
      expect(state.licensePayments).toHaveLength(1);
    });
  });
});
