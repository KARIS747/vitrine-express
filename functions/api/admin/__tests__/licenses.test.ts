import { describe, it, expect } from 'vitest';
import { onRequestGet, onRequestPost, onRequestPatch } from '../licenses';
import { createMockD1 } from '../../../_lib/__tests__/mockD1';

describe('Admin API: /api/admin/licenses', () => {
  const ADMIN_KEY = 'super-secret-admin-pass-2026';
  const PIN_PEPPER = 'secret-pepper-2026';

  const sampleStore = {
    id: 'store_123',
    slug: 'boutique-test',
    name: 'Boutique Test',
    whatsapp_number: '237699112233',
    city: 'Douala',
    quarter: 'Akwa',
    max_products: 20,
    pin_code: 'hmac-sha256$salt$hash',
    expires_at: '2026-12-31T23:59:59.000Z',
    is_active: 1,
    created_at: '2026-10-01',
  };

  const authHeaders = {
    'X-Admin-Key': ADMIN_KEY,
    'Content-Type': 'application/json',
  };

  describe('Authentication Guard', () => {
    it('blocks request without admin key or session (401)', async () => {
      const db = createMockD1({ stores: [sampleStore] });
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'GET',
      });

      const res = await onRequestGet({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(401);
    });
  });

  describe('onRequestGet (List Stores)', () => {
    it('returns stores list and strips PIN hashes for security', async () => {
      const db = createMockD1({ stores: [sampleStore] });
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'GET',
        headers: authHeaders,
      });

      const res = await onRequestGet({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.stores).toHaveLength(1);
      expect(data.stores[0].name).toBe('Boutique Test');
      // Crucial security check: pin_code must NEVER be returned to the client
      expect(data.stores[0].pin_code).toBeUndefined();
    });
  });

  describe('onRequestPost (Create Store & License)', () => {
    it('rejects creation if storeName is missing', async () => {
      const db = createMockD1();
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ storeName: '', whatsappNumber: '237699887766' }),
      });

      const res = await onRequestPost({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('Le nom de la boutique doit comporter au moins 2 caractères');
    });

    it('rejects creation if WhatsApp number is invalid', async () => {
      const db = createMockD1();
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ storeName: 'Karis Store', whatsappNumber: '123' }),
      });

      const res = await onRequestPost({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('Numéro WhatsApp invalide');
    });

    it('rejects creation if slug already exists (409)', async () => {
      const db = createMockD1({ stores: [sampleStore] });
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          storeName: 'Boutique Test',
          slug: 'boutique-test',
          whatsappNumber: '237699887766',
        }),
      });

      const res = await onRequestPost({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error).toContain('déjà utilisé');
    });

    it('rejects creation if WhatsApp is already used by another store', async () => {
      const db = createMockD1({ stores: [sampleStore] });
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          storeName: 'Autre Boutique',
          slug: 'autre-boutique',
          whatsappNumber: sampleStore.whatsapp_number,
        }),
      });

      const res = await onRequestPost({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error).toContain('Une boutique est déjà associée à ce numéro WhatsApp');
    });

    it('creates store, category, and license successfully', async () => {
      const db = createMockD1();
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          storeName: 'Nouvelle Boutique',
          slug: 'nouvelle-boutique',
          whatsappNumber: '237655443322',
          city: 'Douala',
          quarter: 'Bonamoussadi',
          maxProducts: 50,
          durationMonths: 12,
        }),
      });

      const res = await onRequestPost({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.licenseKey).toMatch(/^LIC-[A-Z0-9]+-[A-Z0-9]+$/);
      expect(data.pinCode).toHaveLength(6); // Default generated PIN
      expect(data.expiresAt).toBeTruthy();
    });

    it('creates a Pro store with 30 products and records the 8000 FCFA payment', async () => {
      const db = createMockD1();
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          storeName: 'Boutique Pro',
          slug: 'boutique-pro',
          whatsappNumber: '237699000000',
          plan: 'pro',
          durationMonths: 12,
        }),
      });

      const res = await onRequestPost({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.plan).toBe('pro');
      expect(data.pricePaid).toBe(8000);
      expect(data.store.max_products).toBe(30);
      expect(data.store.price_paid).toBe(8000);
      expect(db.licensePayments).toHaveLength(1);
      expect(db.licensePayments[0]).toMatchObject({ plan: 'pro', amount: 8000, status: 'paid' });
    });
  });

  describe('onRequestPatch (Admin Actions)', () => {
    it('updates product quota successfully (updateQuota)', async () => {
      const currentStore = { ...sampleStore, id: 'store_123', max_products: 20 };
      const db = createMockD1({ stores: [currentStore] });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'updateQuota',
          maxProducts: 80,
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(currentStore.max_products).toBe(80);
    });

    it('resets merchant PIN code and returns clear PIN (resetPin)', async () => {
      const currentStore = { ...sampleStore, id: 'store_123' };
      const db = createMockD1({ stores: [currentStore] });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'resetPin',
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.pinCode).toBeTruthy();
      expect(data.pinCode).toHaveLength(6);
      expect(currentStore.pin_code.startsWith('hmac-sha256$')).toBe(true);
    });

    it('renews license and extends expiry (renew)', async () => {
      const currentStore = { ...sampleStore, id: 'store_123', expires_at: '2026-12-01T00:00:00.000Z' };
      const db = createMockD1({ stores: [currentStore] });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'renew',
          additionalMonths: 12,
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(new Date(currentStore.expires_at).getFullYear()).toBe(2027);
    });

    it('records renewal payment and does not reactivate a suspended store', async () => {
      const currentStore = {
        ...sampleStore,
        id: 'store_123',
        is_active: 0,
        expires_at: '2026-11-01T00:00:00.000Z',
      };
      const db = createMockD1({ stores: [currentStore] });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'renew',
          plan: 'pro',
          additionalMonths: 12,
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.store.is_active).toBe(0);
      expect(data.store.price_paid).toBe(8000);
      expect(data.store.max_products).toBe(30);
    });

    it('persists payment metadata on renewal', async () => {
      const currentStore = { ...sampleStore, id: 'store_123', expires_at: '2026-11-01T00:00:00.000Z' };
      const db = createMockD1({ stores: [currentStore] });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'renew',
          plan: 'pro',
          additionalMonths: 12,
          paymentOperator: 'MTN MoMo',
          paymentReference: 'TXN-987654',
          note: 'capture reçue sur WhatsApp',
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      const lastPayment = db.licensePayments[db.licensePayments.length - 1];
      expect(lastPayment.status).toBe('paid');
      expect(lastPayment.note).toContain('Opérateur MTN MoMo');
      expect(lastPayment.note).toContain('Référence TXN-987654');
      expect(lastPayment.note).toContain('capture reçue sur WhatsApp');
      expect(db.licenses[0].notes).toContain('Référence TXN-987654');
    });

    it('deletes merchant sessions when resetting PIN', async () => {
      const currentStore = { ...sampleStore, id: 'store_123' };
      const db = createMockD1({
        stores: [currentStore],
        sessions: [
          { token_hash: 'tok1', scope: 'merchant', store_id: 'store_123', expires_at: '2027-01-01T00:00:00Z' },
          { token_hash: 'tok2', scope: 'merchant', store_id: 'store_123', expires_at: '2027-01-01T00:00:00Z' },
        ],
      });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ storeId: 'store_123', action: 'resetPin' }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      expect(db.sessions).toHaveLength(0);
    });

    it('toggles store active status (toggleStatus)', async () => {
      const currentStore = { ...sampleStore, id: 'store_123', is_active: 1 };
      const db = createMockD1({ stores: [currentStore] });

      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'toggleStatus',
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(200);
      expect(currentStore.is_active).toBe(0);
    });

    it('returns 400 for unknown action', async () => {
      const db = createMockD1({ stores: [sampleStore] });
      const req = new Request('http://localhost/api/admin/licenses', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          storeId: 'store_123',
          action: 'invalidAction',
        }),
      });

      const res = await onRequestPatch({
        request: req,
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });

      expect(res.status).toBe(400);
    });
  });

  describe('Referral Program Actions', () => {
    it('assigns and revokes a referral code manually (assignReferralCode / revokeReferralCode)', async () => {
      const store = { ...sampleStore, id: 'store_ref_owner', referral_code: null };
      const db = createMockD1({ stores: [store] });

      // Rejects global promo code
      const resPromo = await onRequestPatch({
        request: new Request('http://localhost/api/admin/licenses', {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ storeId: 'store_ref_owner', action: 'assignReferralCode', referralCode: 'VIP237' }),
        }),
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });
      expect(resPromo.status).toBe(400);

      // Assigns auto-generated referral code
      const resAssign = await onRequestPatch({
        request: new Request('http://localhost/api/admin/licenses', {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ storeId: 'store_ref_owner', action: 'assignReferralCode' }),
        }),
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });
      expect(resAssign.status).toBe(200);
      const dataAssign = await resAssign.json();
      expect(dataAssign.referralCode).toMatch(/^REF[A-Z0-9]{6}$/);
      expect(store.referral_code).toBe(dataAssign.referralCode);

      // Revokes referral code
      const resRevoke = await onRequestPatch({
        request: new Request('http://localhost/api/admin/licenses', {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ storeId: 'store_ref_owner', action: 'revokeReferralCode' }),
        }),
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });
      expect(resRevoke.status).toBe(200);
      expect(store.referral_code).toBeNull();
    });

    it('applies referral discount ONLY for the 1st year and credits 10% commission once, then normal price on 2nd year', async () => {
      const referrer = {
        ...sampleStore,
        id: 'store_referrer',
        name: 'Boutique Parrain',
        referral_code: 'REFPAR11',
      };
      const referred = {
        ...sampleStore,
        id: 'store_referred',
        name: 'Boutique Filleule',
        max_products: 8,
        referred_by_store_id: 'store_referrer',
      };
      const db = createMockD1({ stores: [referrer, referred] });

      // 1st year payment (Pro 12 months): 5000 FCFA (promo) + 500 FCFA (10% commission)
      const resYear1 = await onRequestPatch({
        request: new Request('http://localhost/api/admin/licenses', {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            storeId: 'store_referred',
            action: 'renew',
            plan: 'pro',
            additionalMonths: 12,
          }),
        }),
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });
      expect(resYear1.status).toBe(200);
      const dataYear1 = await resYear1.json();
      expect(dataYear1.amountPaid).toBe(5000);
      expect(dataYear1.promoApplied).toBe(true);
      expect(dataYear1.referralCommission).toBe(500);
      expect(db.referralCredits).toHaveLength(1);
      expect(db.referralCredits[0].amount).toBe(500);
      expect(db.referralCredits[0].status).toBe('due');

      // 2nd year renewal: normal price (8000 FCFA), NO referral discount, NO second commission
      const resYear2 = await onRequestPatch({
        request: new Request('http://localhost/api/admin/licenses', {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            storeId: 'store_referred',
            action: 'renew',
            plan: 'pro',
            additionalMonths: 12,
          }),
        }),
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });
      expect(resYear2.status).toBe(200);
      const dataYear2 = await resYear2.json();
      expect(dataYear2.amountPaid).toBe(8000);
      expect(dataYear2.promoApplied).toBe(false);
      expect(dataYear2.referralCommission).toBeUndefined();
      expect(db.referralCredits).toHaveLength(1);

      // Mark referral credits as paid
      const resPaid = await onRequestPatch({
        request: new Request('http://localhost/api/admin/licenses', {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            storeId: 'store_referrer',
            action: 'markReferralCreditsPaid',
          }),
        }),
        env: { DB: db, ADMIN_KEY, PIN_PEPPER },
      });
      expect(resPaid.status).toBe(200);
      const dataPaid = await resPaid.json();
      expect(dataPaid.markedPaid).toBe(1);
      expect(db.referralCredits[0].status).toBe('paid');
      expect(dataPaid.store.referral_credits_due).toBe(0);
    });
  });
});
