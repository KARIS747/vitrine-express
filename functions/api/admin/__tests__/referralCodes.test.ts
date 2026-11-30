import { describe, it, expect } from 'vitest';
import { onRequestGet, onRequestPost } from '../referral-codes/index';
import { onRequestDelete, onRequestGet as onRequestGetOne, onRequestPatch } from '../referral-codes/[codeId]';
import { onRequestPost as onRequestMarkPaid } from '../referral-codes/[codeId]/mark-paid';
import { createMockD1 } from '../../../_lib/__tests__/mockD1';

const ADMIN_KEY = 'super-secret-admin-pass-2026';
const authHeaders = { 'X-Admin-Key': ADMIN_KEY, 'Content-Type': 'application/json' };

function seed(db: ReturnType<typeof createMockD1>) {
  db.referralPartners.push({ id: 'rpart_1', name: 'Association des vendeurs', whatsapp: null, email: null, note: null });
  db.referralCodes.push({
    id: 'rcode_1',
    code: 'REF123456',
    partner_id: 'rpart_1',
    commission_rate_pct: 10,
    status: 'active',
    origin: 'external',
  });
}

describe('Admin API: /api/admin/referral-codes', () => {
  it('requires admin access', async () => {
    const db = createMockD1();
    const res = await onRequestGet({ request: new Request('http://localhost/api/admin/referral-codes'), env: { DB: db } });
    expect(res.status).toBe(401);
  });

  it('creates, lists, updates and deletes a code', async () => {
    const db = createMockD1();
    const created = await onRequestPost({
      request: new Request('http://localhost/api/admin/referral-codes', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ partnerName: 'Promoteur Test', code: ' partner1 ', commissionRatePct: 15 }),
      }),
      env: { DB: db, ADMIN_KEY },
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.code.code).toBe('PARTNER1');
    expect(createdBody.code.commissionRatePct).toBe(15);
    expect(createdBody.code.partner.whatsapp).toBeNull();

    const list = await onRequestGet({
      request: new Request('http://localhost/api/admin/referral-codes', { headers: authHeaders }),
      env: { DB: db, ADMIN_KEY },
    });
    expect(list.status).toBe(200);
    expect((await list.json()).codes).toHaveLength(1);

    const id = createdBody.code.id;
    const rate = await onRequestPatch({
      request: new Request(`http://localhost/api/admin/referral-codes/${id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ action: 'setRate', commissionRatePct: 20 }),
      }),
      env: { DB: db, ADMIN_KEY },
      params: { codeId: id },
    });
    expect(rate.status).toBe(200);
    expect((await rate.json()).code.commissionRatePct).toBe(20);

    const detail = await onRequestGetOne({
      request: new Request(`http://localhost/api/admin/referral-codes/${id}`, { headers: authHeaders }),
      env: { DB: db, ADMIN_KEY },
      params: { codeId: id },
    });
    expect(detail.status).toBe(200);

    const deleted = await onRequestDelete({
      request: new Request(`http://localhost/api/admin/referral-codes/${id}`, {
        method: 'DELETE',
        headers: authHeaders,
      }),
      env: { DB: db, ADMIN_KEY },
      params: { codeId: id },
    });
    expect(deleted.status).toBe(200);
    expect(db.referralCodes).toHaveLength(0);
  });

  it('rejects invalid code, promo code, duplicate and rate out of range', async () => {
    const db = createMockD1();
    seed(db);
    const invalid = await onRequestPost({
      request: new Request('http://localhost/api/admin/referral-codes', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ partnerName: 'X', code: 'ab-c' }),
      }),
      env: { DB: db, ADMIN_KEY },
    });
    expect(invalid.status).toBe(400);

    const reserved = await onRequestPost({
      request: new Request('http://localhost/api/admin/referral-codes', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ partnerName: 'X', code: 'VIP237' }),
      }),
      env: { DB: db, ADMIN_KEY },
    });
    expect(reserved.status).toBe(400);

    const duplicate = await onRequestPost({
      request: new Request('http://localhost/api/admin/referral-codes', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ partnerName: 'X', code: 'REF123456' }),
      }),
      env: { DB: db, ADMIN_KEY },
    });
    expect(duplicate.status).toBe(409);

    const badRate = await onRequestPatch({
      request: new Request('http://localhost/api/admin/referral-codes/rcode_1', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ action: 'setRate', commissionRatePct: 51 }),
      }),
      env: { DB: db, ADMIN_KEY },
      params: { codeId: 'rcode_1' },
    });
    expect(badRate.status).toBe(400);
  });

  it('marks due credits as paid', async () => {
    const db = createMockD1();
    seed(db);
    db.referralCredits.push({
      id: 'refc_1',
      code_id: 'rcode_1',
      partner_id: 'rpart_1',
      referred_store_id: 'store_1',
      amount: 600,
      commission_rate_pct: 12,
      status: 'due',
    });
    const res = await onRequestMarkPaid({
      request: new Request('http://localhost/api/admin/referral-codes/rcode_1/mark-paid', {
        method: 'POST',
        headers: authHeaders,
      }),
      env: { DB: db, ADMIN_KEY },
      params: { codeId: 'rcode_1' },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.markedPaid).toBe(1);
    expect(db.referralCredits[0].status).toBe('paid');
  });
});
