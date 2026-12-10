import { guardAdmin, json, type SecurityEnv } from '../../_lib/security';

export const onRequestGet = async (context: { request: Request; env: SecurityEnv }) => {
  const denial = await guardAdmin(context.request, context.env);
  if (denial) return denial;

  try {
    const db = context.env.DB;
    const errors = await db
      .prepare(`
        SELECT id, source, message, stack, url, user_agent, store_id, release, created_at
        FROM error_events
        ORDER BY created_at DESC
        LIMIT 50
      `)
      .all();
    const totals = await db
      .prepare(`
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN source = 'client' THEN 1 ELSE 0 END), 0) AS client,
          COALESCE(SUM(CASE WHEN source = 'server' THEN 1 ELSE 0 END), 0) AS server,
          COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS last_24h
        FROM error_events
      `)
      .bind(new Date(Date.now() - 24 * 3600 * 1000).toISOString())
      .first();

    return json({
      success: true,
      errors: errors.results ?? [],
      totals: {
        total: Number(totals?.total) || 0,
        client: Number(totals?.client) || 0,
        server: Number(totals?.server) || 0,
        last24h: Number(totals?.last_24h) || 0,
      },
    });
  } catch {
    return json({ success: true, errors: [], totals: { total: 0, client: 0, server: 0, last24h: 0 } });
  }
};
