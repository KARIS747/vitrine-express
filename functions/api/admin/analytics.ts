import { guardAdmin, json, type SecurityEnv } from '../../_lib/security';

export const onRequestGet = async (context: { request: Request; env: SecurityEnv }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;

  const emptyTotals = {
    landingOpens: 0,
    storeCreated: 0,
    whatsappClicks: 0,
    stores: 0,
    storesWithProducts: 0,
    storesActive: 0,
    storesExpired: 0,
    storesFree: 0,
    storesPro: 0,
    storesPremium: 0,
    referredStores: 0,
    referralDue: 0,
    referralPaid: 0,
  };

  try {
    const db = context.env.DB;
    const now = new Date().toISOString();
    const events = await db
      .prepare('SELECT event, COUNT(*) AS total FROM analytics_events GROUP BY event')
      .all();
    const campaigns = await db
      .prepare("SELECT campaign, COUNT(*) AS total FROM analytics_events WHERE campaign IS NOT NULL AND campaign <> '' GROUP BY campaign ORDER BY total DESC LIMIT 5")
      .all();
    const days: string[] = [];
    for (let offset = 29; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setUTCDate(date.getUTCDate() - offset);
      days.push(date.toISOString().slice(0, 10));
    }
    const dailyRows = await db
      .prepare(`
        SELECT substr(created_at, 1, 10) AS day, event, COUNT(*) AS total
        FROM analytics_events
        WHERE created_at >= ?
        GROUP BY day, event
      `)
      .bind(`${days[0]}T00:00:00`)
      .all();
    const dailyMap = new Map(
      days.map((day) => [day, { day, landingOpens: 0, storeCreated: 0, whatsappClicks: 0 }]),
    );
    for (const row of dailyRows.results ?? []) {
      const entry = dailyMap.get(String(row.day));
      if (!entry) continue;
      const total = Number(row.total) || 0;
      if (row.event === 'landing_open') entry.landingOpens = total;
      else if (row.event === 'store_created') entry.storeCreated = total;
      else if (row.event === 'whatsapp_order_click') entry.whatsappClicks = total;
    }
    const storesRow = await db.prepare('SELECT COUNT(*) AS total FROM stores').first();
    const activeStoresRow = await db.prepare('SELECT COUNT(DISTINCT store_id) AS total FROM products').first();
    const planRows = await db
      .prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active,
          COALESCE(SUM(CASE WHEN expires_at <= ? THEN 1 ELSE 0 END), 0) AS expired,
          COALESCE(SUM(CASE WHEN max_products <= 8 THEN 1 ELSE 0 END), 0) AS free,
          COALESCE(SUM(CASE WHEN max_products > 8 AND max_products < 999 THEN 1 ELSE 0 END), 0) AS pro,
          COALESCE(SUM(CASE WHEN max_products >= 999 THEN 1 ELSE 0 END), 0) AS premium,
          COALESCE(SUM(CASE WHEN referred_by_code_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS referred
        FROM stores
      `)
      .bind(now)
      .first();
    const creditsRow = await db
      .prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN status = 'due' THEN amount ELSE 0 END), 0) AS due,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS paid
        FROM referral_credits
      `)
      .first();
    const recent = await db
      .prepare(`
        SELECT
          s.id, s.name, s.slug, s.created_at, s.max_products,
          (SELECT rc2.code FROM referral_codes rc2 WHERE rc2.id = s.referred_by_code_id) AS referral_code,
          (SELECT rp2.name FROM referral_codes rc2 JOIN referral_partners rp2 ON rp2.id = rc2.partner_id WHERE rc2.id = s.referred_by_code_id) AS referral_partner_name
        FROM stores s
        ORDER BY s.created_at DESC
        LIMIT 8
      `)
      .all();

    const byEvent: Record<string, number> = {};
    for (const row of events.results ?? []) {
      byEvent[String(row.event)] = Number(row.total) || 0;
    }

    return json({
      success: true,
      totals: {
        landingOpens: byEvent.landing_open ?? 0,
        storeCreated: byEvent.store_created ?? 0,
        whatsappClicks: byEvent.whatsapp_order_click ?? 0,
        stores: Number(storesRow?.total) || 0,
        storesWithProducts: Number(activeStoresRow?.total) || 0,
        storesActive: Number(planRows?.active) || 0,
        storesExpired: Number(planRows?.expired) || 0,
        storesFree: Number(planRows?.free) || 0,
        storesPro: Number(planRows?.pro) || 0,
        storesPremium: Number(planRows?.premium) || 0,
        referredStores: Number(planRows?.referred) || 0,
        referralDue: Number(creditsRow?.due) || 0,
        referralPaid: Number(creditsRow?.paid) || 0,
      },
      campaigns: campaigns.results ?? [],
      recentStores: recent.results ?? [],
      daily: Array.from(dailyMap.values()),
    });
  } catch {
    return json({ success: true, totals: emptyTotals, campaigns: [], recentStores: [], daily: [] });
  }
};
