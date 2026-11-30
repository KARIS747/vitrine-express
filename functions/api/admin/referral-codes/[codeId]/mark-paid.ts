import { guardAdmin, json, type SecurityEnv } from "../../../../_lib/security";

export const onRequestPost = async (context: { request: Request; env: SecurityEnv; params: { codeId: string } }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;
  const db = context.env.DB;
  const codeId = context.params.codeId;
  try {
    const existing = await db.prepare(`SELECT id FROM referral_codes WHERE id = ? LIMIT 1`).bind(codeId).first();
    if (!existing) return json({ error: "Code de parrainage introuvable" }, 404);
    const update = await db
      .prepare(`UPDATE referral_credits SET status = 'paid' WHERE code_id = ? AND status = 'due'`)
      .bind(codeId)
      .run();
    const markedPaid = Number(update?.meta?.changes) || 0;
    const totals = await db
      .prepare(`SELECT COALESCE(SUM(CASE WHEN status='due' THEN amount ELSE 0 END),0) AS credits_due, COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) AS credits_paid FROM referral_credits WHERE code_id = ?`)
      .bind(codeId)
      .first();
    return json({
      success: true,
      markedPaid,
      creditsDue: Number(totals?.credits_due) || 0,
      creditsPaid: Number(totals?.credits_paid) || 0,
    });
  } catch {
    return json({ error: "Erreur serveur D1" }, 500);
  }
};
