import { describe, expect, it, vi, afterEach } from "vitest";
import { onRequestPost as initPayment } from "../payments/init";
import { onRequestGet as getPaymentStatus } from "../payments/[id]";
import { MERCHANT_SESSION_COOKIE, sha256Hex } from "../../../_lib/security";

function createPaymentMockDb(initialStore: any, initialTxs: any[] = []) {
  const stores = [initialStore];
  const txs = [...initialTxs];
  const sessions: any[] = [];

  return {
    stores,
    txs,
    sessions,
    prepare(sql: string) {
      const norm = sql.replace(/\s+/g, " ").trim();
      return {
        bind(...params: any[]) {
          return {
            async run() {
              if (norm.startsWith("INSERT INTO sessions")) {
                sessions.push({
                  token_hash: params[0],
                  scope: params[1],
                  store_id: params[2],
                  expires_at: params[3],
                });
                return { meta: { changes: 1 } };
              }
              if (norm.startsWith("INSERT INTO payment_transactions")) {
                txs.push({
                  id: params[0],
                  store_id: params[1],
                  plan: params[2],
                  months: params[3],
                  amount: params[4],
                  currency: "XOF",
                  provider: "geniuspay",
                  status: "pending",
                  promo_applied: params[5],
                  provider_reference: null,
                  provider_payment_id: null,
                  checkout_url: null,
                  created_at: params[6],
                  updated_at: params[7],
                });
                return { meta: { changes: 1 } };
              }
              if (norm.startsWith("UPDATE payment_transactions SET provider_reference")) {
                const tx = txs.find((t) => t.id === params[4]);
                if (tx) {
                  tx.provider_reference = params[0];
                  tx.provider_payment_id = params[1];
                  tx.checkout_url = params[2];
                  tx.updated_at = params[3];
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              if (norm.startsWith("UPDATE payment_transactions SET status = 'failed'")) {
                const tx = txs.find((t) => t.id === params[1] && t.status === "pending");
                if (tx) {
                  tx.status = "failed";
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              return { meta: { changes: 0 } };
            },
            async first() {
              if (norm.includes("FROM sessions WHERE token_hash")) {
                return sessions.find((s) => s.token_hash === params[0]) ?? null;
              }
              if (norm.includes("FROM stores WHERE id = ?")) {
                return stores.find((s) => s.id === params[0]) ?? null;
              }
              if (norm.includes("FROM payment_transactions WHERE id = ? AND store_id = ?")) {
                return txs.find((t) => t.id === params[0] && t.store_id === params[1]) ?? null;
              }
              return null;
            },
          };
        },
      };
    },
  };
}

async function seedSession(db: ReturnType<typeof createPaymentMockDb>, storeId: string) {
  const rawToken = "test_token_123";
  const tokenHash = await sha256Hex(rawToken);
  db.sessions.push({
    token_hash: tokenHash,
    scope: "merchant",
    store_id: storeId,
    expires_at: "2030-01-01T00:00:00.000Z",
  });
  return `${MERCHANT_SESSION_COOKIE}=${rawToken}`;
}

describe("Merchant Payments API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const baseEnv = (db: any) => ({
    DB: db,
    PIN_PEPPER: "pepper",
    GENIUSPAY_PUBLIC_KEY: "sk_sandbox_pub",
    GENIUSPAY_SECRET_KEY: "ss_sandbox_sec",
  });

  it("rejects unauthenticated init requests (401)", async () => {
    const db = createPaymentMockDb({ id: "store_1", is_active: 1 });
    const req = new Request("https://vitrine-express.pages.dev/api/merchant/payments/init", {
      method: "POST",
      body: JSON.stringify({ plan: "pro" }),
    });
    const res = await initPayment({ request: req, env: baseEnv(db) });
    expect(res.status).toBe(401);
  });

  it("rejects decouverte plan on init (400)", async () => {
    const db = createPaymentMockDb({ id: "store_1", is_active: 1, max_products: 8 });
    const cookie = await seedSession(db, "store_1");
    const req = new Request("https://vitrine-express.pages.dev/api/merchant/payments/init", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "decouverte" }),
    });
    const res = await initPayment({ request: req, env: baseEnv(db) });
    expect(res.status).toBe(400);
  });

  it("initiates GeniusPay checkout with XOF, /merchant return URLs, and promo price when eligible", async () => {
    const db = createPaymentMockDb({
      id: "store_1",
      slug: "ma-boutique",
      name: "Ma Boutique",
      whatsapp_number: "237699000000",
      is_active: 1,
      max_products: 8,
      referral_discount_eligible: 1,
      referral_discount_used: 0,
    });
    const cookie = await seedSession(db, "store_1");

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 42,
            reference: "SANDBOX_REF_1",
            checkout_url: "https://geniuspay.ci/checkout/SANDBOX_REF_1",
          },
        }),
        { status: 201 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new Request("https://vitrine-express.pages.dev/api/merchant/payments/init", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "pro", months: 12, email: "marchand@example.com", operator: "mtn_money", phone: "237699111222" }),
    });
    const res = await initPayment({ request: req, env: baseEnv(db) });
    expect(res.status).toBe(200);

    const json: any = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(5000);
    expect(json.promoApplied).toBe(true);
    expect(json.currency).toBe("XOF");
    expect(json.checkoutUrl).toBe("https://geniuspay.ci/checkout/SANDBOX_REF_1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as any;
    const sentBody = JSON.parse(init.body);
    expect(sentBody.currency).toBe("XOF");
    expect(sentBody.amount).toBe(5000);
    expect(sentBody.success_url).toContain("/merchant?payment=success&tx=");
    expect(sentBody.error_url).toContain("/merchant?payment=error&tx=");
    expect(sentBody.payment_method).toBe("mtn_money");
    expect(sentBody.mmo_provider).toBe("MTN_MOMO_CMR");
    expect(sentBody.customer.phone).toBe("+237699111222");
    expect(sentBody.customer.email).toBe("marchand@example.com");
    expect(init.headers.Accept).toBe("application/json");
  });

  it("does not force payment_method for Orange Money (avoids the OTP gateway)", async () => {
    const db = createPaymentMockDb({
      id: "store_1",
      slug: "ma-boutique",
      name: "Ma Boutique",
      whatsapp_number: "237699000000",
      is_active: 1,
      max_products: 8,
    });
    const cookie = await seedSession(db, "store_1");

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { id: 43, reference: "SANDBOX_REF_2", checkout_url: "https://geniuspay.ci/checkout/SANDBOX_REF_2" },
        }),
        { status: 201 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new Request("https://vitrine-express.pages.dev/api/merchant/payments/init", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "pro", months: 12, operator: "orange_money", phone: "237699111222" }),
    });
    const res = await initPayment({ request: req, env: baseEnv(db) });
    expect(res.status).toBe(200);

    const [, init] = fetchMock.mock.calls[0] as any;
    const sentBody = JSON.parse(init.body);
    expect(sentBody.payment_method).toBeUndefined();
    expect(sentBody.mmo_provider).toBe("ORANGE_CMR");
    expect(sentBody.customer.phone).toBe("+237699111222");
  });

  it("returns transaction status only for the authenticated store owner", async () => {
    const db = createPaymentMockDb(
      { id: "store_1", is_active: 1 },
      [
        { id: "gptx_own", store_id: "store_1", plan: "pro", amount: 8000, status: "paid" },
        { id: "gptx_other", store_id: "store_2", plan: "pro", amount: 8000, status: "paid" },
      ],
    );
    const cookie = await seedSession(db, "store_1");

    const okRes = await getPaymentStatus({
      request: new Request("https://vitrine-express.pages.dev/api/merchant/payments/gptx_own", {
        headers: { Cookie: cookie },
      }),
      env: baseEnv(db),
      params: { id: "gptx_own" },
    });
    expect(okRes.status).toBe(200);
    const okJson: any = await okRes.json();
    expect(okJson.transaction.status).toBe("paid");

    const forbiddenRes = await getPaymentStatus({
      request: new Request("https://vitrine-express.pages.dev/api/merchant/payments/gptx_other", {
        headers: { Cookie: cookie },
      }),
      env: baseEnv(db),
      params: { id: "gptx_other" },
    });
    expect(forbiddenRes.status).toBe(404);
  });
});
