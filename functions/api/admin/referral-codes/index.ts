import { guardAdmin, json, type SecurityEnv } from "../../../_lib/security";
import { isPromoCode } from "../../../_lib/plans";
import {
  generateReferralCode,
  isValidReferralCode,
  normalizeReferralCode,
} from "../../../_lib/referral";

const CODE_SQL = `
  SELECT
    c.id, c.code, c.commission_rate_pct, c.status, c.origin, c.created_at, c.updated_at,
    p.id AS partner_id, p.name AS partner_name, p.whatsapp AS partner_whatsapp,
    p.email AS partner_email, p.note AS partner_note,
    (SELECT COUNT(*) FROM stores s WHERE s.referred_by_code_id = c.id) AS referrals_count,
    COALESCE((SELECT SUM(rc.amount) FROM referral_credits rc WHERE rc.code_id = c.id AND rc.status = 'due'), 0) AS credits_due,
    COALESCE((SELECT SUM(rc.amount) FROM referral_credits rc WHERE rc.code_id = c.id AND rc.status = 'paid'), 0) AS credits_paid
  FROM referral_codes c
  JOIN referral_partners p ON p.id = c.partner_id
`;

function cleanText(value: unknown, max: number): string | null {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  return text || null;
}

function parseRate(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return 10;
  const rate = Number(value);
  if (!Number.isInteger(rate) || rate < 0 || rate > 50) return null;
  return rate;
}

function summary(row: any) {
  return {
    id: row.id,
    code: row.code,
    partnerName: row.partner_name,
    commissionRatePct: Number(row.commission_rate_pct),
    status: row.status,
    origin: row.origin,
    referralsCount: Number(row.referrals_count) || 0,
    creditsDue: Number(row.credits_due) || 0,
    creditsPaid: Number(row.credits_paid) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getDetail(db: any, codeId: string) {
  const row = await db.prepare(`${CODE_SQL} WHERE c.id = ?`).bind(codeId).first();
  if (!row) return null;
  const filleuls = await db
    .prepare(`SELECT id, name, created_at FROM stores WHERE referred_by_code_id = ? ORDER BY created_at DESC`)
    .bind(codeId)
    .all();
  const credits = await db
    .prepare(`
      SELECT rc.id, rc.referred_store_id, rc.amount, rc.commission_rate_pct, rc.status, rc.note, rc.created_at, s.name AS store_name
      FROM referral_credits rc
      LEFT JOIN stores s ON s.id = rc.referred_store_id
      WHERE rc.code_id = ?
      ORDER BY rc.created_at DESC
    `)
    .bind(codeId)
    .all();
  return {
    ...summary(row),
    partner: {
      id: row.partner_id,
      name: row.partner_name,
      whatsapp: row.partner_whatsapp ?? null,
      email: row.partner_email ?? null,
      note: row.partner_note ?? null,
    },
    filleuls: (filleuls.results ?? []).map((store: any) => ({
      storeId: store.id,
      storeName: store.name,
      createdAt: store.created_at,
    })),
    credits: (credits.results ?? []).map((credit: any) => ({
      id: credit.id,
      referredStoreId: credit.referred_store_id ?? null,
      storeName: credit.store_name ?? null,
      amount: Number(credit.amount) || 0,
      commissionRatePct: Number(credit.commission_rate_pct) || 0,
      status: credit.status,
      note: credit.note ?? '',
      createdAt: credit.created_at,
    })),
  };
}

export const onRequestGet = async (context: { request: Request; env: SecurityEnv }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;
  const db = context.env.DB;
  try {
    const codes = await db.prepare(`${CODE_SQL} ORDER BY c.created_at DESC`).all();
    return json({ success: true, codes: (codes.results ?? []).map(summary) });
  } catch {
    return json({ error: "Erreur serveur D1" }, 500);
  }
};

export const onRequestPost = async (context: { request: Request; env: SecurityEnv }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;
  const db = context.env.DB;
  let body: any;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const partnerName = cleanText(body.partnerName, 80);
  if (!partnerName) {
    return json({ error: "Le nom du promoteur est obligatoire", field: "partnerName" }, 400);
  }
  const rate = parseRate(body.commissionRatePct);
  if (rate === null) {
    return json({ error: "Le taux de commission doit être un entier entre 0 et 50", field: "commissionRatePct" }, 400);
  }

  let code = normalizeReferralCode(body.code);
  if (body.code !== undefined && body.code !== null && String(body.code).trim() && !isValidReferralCode(code)) {
    return json({ error: "Code invalide : 4 à 16 lettres majuscules ou chiffres", field: "code" }, 400);
  }
  if (code && isPromoCode(code)) {
    return json({ error: "Ce code est réservé aux promotions globales", field: "code" }, 400);
  }

  try {
    if (!code) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = generateReferralCode();
        const clash = await db.prepare(`SELECT id FROM referral_codes WHERE code = ? LIMIT 1`).bind(candidate).first();
        if (!clash) {
          code = candidate;
          break;
        }
      }
    }
    if (!code) return json({ error: "Impossible de générer un code parrain unique" }, 500);

    const clash = await db.prepare(`SELECT id FROM referral_codes WHERE code = ? LIMIT 1`).bind(code).first();
    if (clash) return json({ error: "Ce code de parrainage existe déjà", field: "code" }, 409);

    const codeId = `rcode_${crypto.randomUUID().slice(0, 8)}`;
    const partnerId = `rpart_${crypto.randomUUID().slice(0, 8)}`;
    await db.batch([
      db.prepare(`INSERT INTO referral_partners (id, name, whatsapp, email, note) VALUES (?, ?, ?, ?, ?)`)
        .bind(partnerId, partnerName, cleanText(body.whatsapp, 40), cleanText(body.email, 120), cleanText(body.note, 300)),
      db.prepare(`INSERT INTO referral_codes (id, code, partner_id, commission_rate_pct, status, origin) VALUES (?, ?, ?, ?, 'active', 'external')`)
        .bind(codeId, code, partnerId, rate),
    ]);
    const detail = await getDetail(db, codeId);
    return json({ success: true, code: detail }, 201);
  } catch {
    return json({ error: "Erreur serveur D1" }, 500);
  }
};
