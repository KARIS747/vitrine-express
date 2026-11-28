import { describe, it, expect } from 'vitest';
import { onRequestGet } from '../referral';
import { createMockD1 } from '../../../_lib/__tests__/mockD1';
import { createSession, MERCHANT_SESSION_COOKIE, SESSION_TTLS } from '../../../_lib/security';

describe('Merchant API: GET /api/merchant/referral', () => {
  it('returns 401 when merchant is not authenticated', async () => {
    const db = createMockD1();
    const req = new Request('http://localhost/api/merchant/referral');
    const res = await onRequestGet({ request: req, env: { DB: db } });
    expect(res.status).toBe(401);
  });

  it('returns null referralCode when store has no assigned referral code', async () => {
    const store = {
      id: 'store_no_ref',
      name: 'Sans Code',
      slug: 'sans-code',
      is_active: 1,
      expires_at: '2027-01-01T00:00:00.000Z',
    };
    const db = createMockD1({ stores: [store] });
    const reqInit = new Request('http://localhost/api/merchant/referral');
    const { token } = await createSession(db as any, 'merchant', 'store_no_ref', reqInit, SESSION_TTLS.merchant);

    const req = new Request('http://localhost/api/merchant/referral', {
      headers: { Cookie: `${MERCHANT_SESSION_COOKIE}=${token}` },
    });
    const res = await onRequestGet({ request: req, env: { DB: db } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.referralCode).toBeNull();
    expect(body.referralsCount).toBe(0);
    expect(body.creditsDue).toBe(0);
    expect(body.creditsPaid).toBe(0);
  });

  it('returns referral code, count and commissions due/paid for an eligible store', async () => {
    const referrer = {
      id: 'store_parrain',
      name: 'Parrain',
      slug: 'parrain',
      referral_code: 'REFBOSS1',
      is_active: 1,
      expires_at: '2027-01-01T00:00:00.000Z',
    };
    const child1 = { id: 'child_1', name: 'Filleul 1', referred_by_store_id: 'store_parrain', is_active: 1 };
    const child2 = { id: 'child_2', name: 'Filleul 2', referred_by_store_id: 'store_parrain', is_active: 1 };
    const db = createMockD1({
      stores: [referrer, child1, child2],
      referral_credits: [
        { id: 'rc_1', referrer_store_id: 'store_parrain', referred_store_id: 'child_1', amount: 500, status: 'paid' },
        { id: 'rc_2', referrer_store_id: 'store_parrain', referred_store_id: 'child_2', amount: 1400, status: 'due' },
      ],
    });
    const reqInit = new Request('http://localhost/api/merchant/referral');
    const { token } = await createSession(db as any, 'merchant', 'store_parrain', reqInit, SESSION_TTLS.merchant);

    const req = new Request('http://localhost/api/merchant/referral', {
      headers: { Cookie: `${MERCHANT_SESSION_COOKIE}=${token}` },
    });
    const res = await onRequestGet({ request: req, env: { DB: db } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.referralCode).toBe('REFBOSS1');
    expect(body.referralsCount).toBe(2);
    expect(body.creditsDue).toBe(1400);
    expect(body.creditsPaid).toBe(500);
  });
});
