import { describe, it, expect } from 'vitest';
import { onRequestGet, onRequestPost } from '../register';
import { createMockD1 } from '../../_lib/__tests__/mockD1';
import { hashPin } from '../../_lib/security';

describe('Register API: POST /api/register', () => {
  const PIN_PEPPER = 'secret-pepper-2026';

  const basePayload = {
    storeName: 'Boutique Elegance',
    whatsappNumber: '237699112233',
    city: 'Douala',
    quarter: 'Akwa',
    contactPreference: 'whatsapp',
    pinCode: '1234',
  };

  const createRequest = (body: any) =>
    new Request('http://localhost/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '192.168.1.100',
      },
      body: JSON.stringify(body),
    });

  it('rejects with 400 when store name is too short', async () => {
    const db = createMockD1();
    const req = createRequest({ ...basePayload, storeName: 'A' });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('nom de la boutique');
  });

  it('rejects with 400 when WhatsApp number is invalid', async () => {
    const db = createMockD1();
    const req = createRequest({ ...basePayload, whatsappNumber: '123' });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Numéro WhatsApp invalide');
  });

  it('rejects with 400 when contact preference is email but email is missing or invalid', async () => {
    const db = createMockD1();
    const req = createRequest({
      ...basePayload,
      contactPreference: 'email',
      contactEmail: 'not-an-email',
    });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('adresse email valide');
  });

  it('rejects with 400 when PIN code is too short (< 4 chars)', async () => {
    const db = createMockD1();
    const req = createRequest({ ...basePayload, pinCode: '12' });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('code PIN');
  });

  it('rejects with 409 when WhatsApp number is already registered for an active store and does not leak store details', async () => {
    const existingStore = {
      id: 'store_existing',
      name: 'Ancienne Boutique',
      slug: 'ancienne-boutique',
      whatsapp_number: '237699112233',
      is_active: 1,
    };
    const db = createMockD1({ stores: [existingStore] });
    const req = createRequest(basePayload);
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('déjà associée');
    // Vérification de non-divulgation des données sensibles (anti-énumération)
    expect(body.error).not.toContain('Ancienne Boutique');
    expect(body.existingSlug).toBeUndefined();
  });

  it('rejects with 403 when cross-origin request attempts CSRF', async () => {
    const db = createMockD1();
    const req = new Request('http://localhost/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'https://evil-hacker.com',
      },
      body: JSON.stringify(basePayload),
    });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('non autorisée');
  });

  it('creates store on Plan Découverte with a 30-day Pro trial and sets session cookie', async () => {
    const db = createMockD1();
    const req = createRequest(basePayload);
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.store).toBeDefined();
    expect(body.store.name).toBe('Boutique Elegance');
    expect(body.store.slug).toBe('boutique-elegance');
    expect(body.store.max_products).toBe(30);
    const trialEnds = new Date(body.store.trial_ends_at).getTime();
    expect(trialEnds).toBeGreaterThan(Date.now() + 29 * 86400000);
    expect(trialEnds).toBeLessThan(Date.now() + 31 * 86400000);
    expect(body.licenseKey).toMatch(/^LIC-FREE-/);
    expect(body.pinCode).toBe('1234');

    // Vérifier la présence du cookie de session HttpOnly
    const cookieHeader = res.headers.get('Set-Cookie');
    expect(cookieHeader).toBeDefined();
    expect(cookieHeader).toContain('ve_session=');
    expect(cookieHeader).toContain('HttpOnly');
  });

  it('creates store with Email contact preference when selected', async () => {
    const db = createMockD1();
    const req = createRequest({
      ...basePayload,
      contactPreference: 'email',
      contactEmail: 'contact@elegance.cm',
    });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.store.contact_preference).toBe('email');
    expect(body.store.contact_email).toBe('contact@elegance.cm');
  });

  it('creates store with custom country and WhatsApp contact', async () => {
    const db = createMockD1();
    const req = createRequest({
      ...basePayload,
      storeName: 'Boutique Abidjan Chic',
      country: 'Côte d’Ivoire',
      city: 'Abidjan',
      quarter: 'Cocody',
    });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.store.country).toBe('Côte d’Ivoire');
    expect(body.store.city).toBe('Abidjan');
    expect(body.store.quarter).toBe('Cocody');
  });

  it('rejects with 409 when store name is already used by an active store', async () => {
    const existingStore = {
      id: 'store_existing_name',
      name: 'Boutique Elegance',
      slug: 'boutique-elegance-old',
      whatsapp_number: '237699999999',
      is_active: 1,
    };
    const db = createMockD1({ stores: [existingStore] });
    const req = createRequest(basePayload);
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('déjà utilisé par une autre boutique');
  });

  it('resumes the existing store session when the PIN matches (reload during signup)', async () => {
    const existingStore = {
      id: 'store_existing',
      name: basePayload.storeName,
      slug: 'boutique-elegance',
      whatsapp_number: basePayload.whatsappNumber,
      license_key: 'LIC-EXIST-1',
      pin_code: await hashPin(basePayload.pinCode, PIN_PEPPER),
      is_active: 1,
      max_products: 8,
      expires_at: '2030-01-01T00:00:00.000Z',
    };
    const db = createMockD1({ stores: [existingStore] });
    const req = createRequest(basePayload);
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.resumed).toBe(true);
    expect(body.store.slug).toBe('boutique-elegance');
    expect(res.headers.get('Set-Cookie')).toContain('ve_session=');
    // Aucune nouvelle boutique créée
    expect(db.stores).toHaveLength(1);
  });

  it('creates store on Plan Pro with valid promo code VIP237 reducing price to 5000 FCFA', async () => {
    const db = createMockD1();
    const req = createRequest({
      ...basePayload,
      selectedPlan: 'pro',
      promoCode: 'VIP237',
    });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.selectedPlan).toBe('pro');
    expect(body.promoApplied).toBe(true);
    expect(body.priceDue).toBe(5000);
  });

  it('handles slug collisions by appending a suffix', async () => {
    const existing = {
      id: 'store_first',
      name: 'Different Name',
      slug: 'boutique-elegance',
      whatsapp_number: '237677000000',
      is_active: 1,
    };
    const db = createMockD1({ stores: [existing] });
    const req = createRequest(basePayload);
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.store.slug).toMatch(/^boutique-elegance-\d+/);
  });

  it('registers store with valid referral code, applies 1st year promo, and snapshots the partner', async () => {
    const db = createMockD1({
      referral_partners: [{ id: 'rpart_1', name: 'Association des vendeurs' }],
      referral_codes: [{ id: 'rcode_1', code: 'REFPAR77', partner_id: 'rpart_1', commission_rate_pct: 12, status: 'active', origin: 'external' }],
    });
    const req = createRequest({
      ...basePayload,
      selectedPlan: 'pro',
      promoCode: 'refpar77',
    });
    const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.referralApplied).toBe(true);
    expect(body.promoApplied).toBe(true);
    expect(body.referredByCodeId).toBe('rcode_1');
    expect(body.referrerName).toBe('Association des vendeurs');
    expect(body.priceDue).toBe(5000);
    const created = db.stores.find((s: any) => s.id === body.store.id);
    expect(created.referred_by_code_id).toBe('rcode_1');
    expect(created.referral_discount_partner_name_snapshot).toBe('Association des vendeurs');
    expect(created.referral_discount_eligible).toBe(1);
  });

  it('rejects with 400 when referral code does not exist or is disabled', async () => {
    const db = createMockD1({
      referral_partners: [{ id: 'rpart_2', name: 'Partenaire suspendu' }],
      referral_codes: [{ id: 'rcode_2', code: 'REFSUSP1', partner_id: 'rpart_2', commission_rate_pct: 10, status: 'disabled', origin: 'legacy' }],
    });

    const resUnknown = await onRequestPost({
      request: createRequest({ ...basePayload, selectedPlan: 'pro', promoCode: 'REF99999' }),
      env: { DB: db, PIN_PEPPER },
    });
    expect(resUnknown.status).toBe(400);

    const resDisabled = await onRequestPost({
      request: createRequest({ ...basePayload, selectedPlan: 'pro', promoCode: 'REFSUSP1' }),
      env: { DB: db, PIN_PEPPER },
    });
    expect(resDisabled.status).toBe(400);
  });

  it('validates promo and referral codes via GET /api/register?code=...', async () => {
    const db = createMockD1({
      referral_partners: [{ id: 'rpart_3', name: 'Boutique Parrain' }],
      referral_codes: [{ id: 'rcode_3', code: 'REFACTIVE', partner_id: 'rpart_3', commission_rate_pct: 10, status: 'active', origin: 'external' }],
    });

    const resPromo = await onRequestGet({
      request: new Request('http://localhost/api/register?code=VIP237'),
      env: { DB: db, PIN_PEPPER },
    });
    expect(await resPromo.json()).toEqual({ valid: true, type: 'promo' });

    const resRef = await onRequestGet({
      request: new Request('http://localhost/api/register?code=REFACTIVE'),
      env: { DB: db, PIN_PEPPER },
    });
    expect(await resRef.json()).toEqual({ valid: true, type: 'referral', referrerName: 'Boutique Parrain' });

    const resInvalid = await onRequestGet({
      request: new Request('http://localhost/api/register?code=REFNOPE'),
      env: { DB: db, PIN_PEPPER },
    });
    expect(await resInvalid.json()).toEqual({ valid: false, type: null });
  });

  it('rate-limits repeated registrations from the same IP with 429', async () => {
    const db = createMockD1();
    for (let i = 0; i < 5; i += 1) {
      const req = createRequest({
        ...basePayload,
        storeName: `Boutique ${i}`,
        whatsappNumber: `23769911220${i}`,
      });
      const res = await onRequestPost({ request: req, env: { DB: db, PIN_PEPPER } });
      expect(res.status).toBe(201);
    }

    const blockedReq = createRequest({
      ...basePayload,
      storeName: 'Boutique 6',
      whatsappNumber: '237699112206',
    });
    const blockedRes = await onRequestPost({ request: blockedReq, env: { DB: db, PIN_PEPPER } });
    expect(blockedRes.status).toBe(429);
  });
});
