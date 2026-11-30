import { guardAdmin, json, type SecurityEnv } from "../../../_lib/security";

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
  const rate = Number(value);
  return Number.isInteger(rate) && rate >= 0 && rate <= 50 ? rate : null;
}

async function getDetail(db: any, codeId: string) {
  const row = await db.prepare(`${CODE_SQL} WHERE c.id = ?`).bind(codeId).first();
  if (!row) return null;
  const filleuls = await db
    .prepare(`SELECT id, name, created_at FROM stores WHERE referred_by_code_id = ? ORDER BY created_at DESC`)
    .bind(codeId)
    .all();
  const credits = await db
    .prepare(`SELECT rc.id, rc.referred_store_id, rc.amount, rc.commission_rate_pct, rc.status, rc.note, rc.created_at, s.name AS store_name
      FROM referral_credits rc LEFT JOIN stores s ON s.id = rc.referred_store_id WHERE rc.code_id = ? ORDER BY rc.created_at DESC`)
    .bind(codeId)
    .all();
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

export const onRequestGet = async (context: { request: Request; env: SecurityEnv; params: { codeId: string } }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;
  try {
    const detail = await getDetail(context.env.DB, context.params.codeId);
    if (!detail) return json({ error: "Code de parrainage introuvable" }, 404);
    return json({ success: true, code: detail });
  } catch {
    return json({ error: "Erreur serveur D1" }, 500);
  }
};

export const onRequestPatch = async (context: { request: Request; env: SecurityEnv; params: { codeId: string } }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;
  const db = context.env.DB;
  let body: any;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const codeId = context.params.codeId;
  try {
    const existing = await db.prepare(`SELECT id FROM referral_codes WHERE id = ? LIMIT 1`).bind(codeId).first();
    if (!existing) return json({ error: "Code de parrainage introuvable" }, 404);

    if (body.action === "setRate") {
      const rate = parseRate(body.commissionRatePct);
      if (rate === null) {
        return json({ error: "Le taux de commission doit être un entier entre 0 et 50", field: "commissionRatePct" }, 400);
      }
      await db.prepare(`UPDATE referral_codes SET commission_rate_pct = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(rate, codeId).run();
    } else if (body.action === "setStatus") {
      if (body.status !== "active" && body.status !== "disabled") {
        return json({ error: "Statut invalide", field: "status" }, 400);
      }
      await db.prepare(`UPDATE referral_codes SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(body.status, codeId).run();
    } else if (body.action === "updatePartner") {
      const name = cleanText(body.partnerName, 80);
      if (body.partnerName !== undefined && String(body.partnerName).trim() && !name) {
        return json({ error: "Le nom du promoteur est obligatoire", field: "partnerName" }, 400);
      }
      const codeRow = await db.prepare(`SELECT partner_id FROM referral_codes WHERE id = ?`).bind(codeId).first();
      if (!codeRow) return json({ error: "Code de parrainage introuvable" }, 404);
      const current = await db.prepare(`SELECT name, whatsapp, email, note FROM referral_partners WHERE id = ?`).bind(codeRow.partner_id).first();
      if (!current) return json({ error: "Partenaire introuvable" }, 404);
      await db.prepare(`UPDATE referral_partners SET name = ?, whatsapp = ?, email = ?, note = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
        .bind(
          name ?? current.name,
          body.whatsapp === undefined ? current.whatsapp : cleanText(body.whatsapp, 40),
          body.email === undefined ? current.email : cleanText(body.email, 120),
          body.note === undefined ? current.note : cleanText(body.note, 300),
          codeRow.partner_id,
        )
        .run();
    } else {
      return json({ error: "Action inconnue" }, 400);
    }

    const detail = await getDetail(db, codeId);
    return json({ success: true, code: detail });
  } catch {
    return json({ error: "Erreur serveur D1" }, 500);
  }
};

export const onRequestDelete = async (context: { request: Request; env: SecurityEnv; params: { codeId: string } }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;
  const db = context.env.DB;
  const codeId = context.params.codeId;
  try {
    const codeRow = await db.prepare(`SELECT id, partner_id FROM referral_codes WHERE id = ? LIMIT 1`).bind(codeId).first();
    if (!codeRow) return json({ error: "Code de parrainage introuvable" }, 404);
    await db.batch([
      db.prepare(`DELETE FROM referral_credits WHERE code_id = ?`).bind(codeId),
      db.prepare(`UPDATE stores SET referred_by_code_id = NULL WHERE referred_by_code_id = ?`).bind(codeId),
      db.prepare(`DELETE FROM referral_codes WHERE id = ?`).bind(codeId),
      db.prepare(`DELETE FROM referral_partners WHERE id = ? AND NOT EXISTS (SELECT 1 FROM referral_codes WHERE partner_id = ?)`)
        .bind(codeRow.partner_id, codeRow.partner_id),
    ]);
    return json({ success: true, deleted: true });
  } catch {
    return json({ error: "Erreur serveur D1" }, 500);
  }
};
