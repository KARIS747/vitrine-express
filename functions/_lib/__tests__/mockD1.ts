export interface MockD1Options {
  stores?: any[];
  licenses?: any[];
  categories?: any[];
  sessions?: any[];
  auth_attempts?: any[];
  products?: any[];
  notifications?: any[];
  notification_reads?: any[];
  license_payments?: any[];
  analytics_events?: any[];
  referral_credits?: any[];
  referral_partners?: any[];
  referral_codes?: any[];
  error_events?: any[];
  payment_transactions?: any[];
}

export function createMockD1(initial: MockD1Options = {}) {
  const stores = [...(initial.stores || [])];
  const licenses = [...(initial.licenses || [])];
  const categories = [...(initial.categories || [])];
  const sessions = [...(initial.sessions || [])];
  const authAttempts = [...(initial.auth_attempts || [])];
  const products = [...(initial.products || [])];
  const notifications = [...(initial.notifications || [])];
  const notificationReads = [...(initial.notification_reads || [])];
  const licensePayments = [...(initial.license_payments || [])];
  const analyticsEvents = [...(initial.analytics_events || [])];
  const referralCredits = [...(initial.referral_credits || [])];
  const referralPartners = [...(initial.referral_partners || [])];
  const referralCodes = [...(initial.referral_codes || [])];
  const errorEvents = [...(initial.error_events || [])];
  const paymentTransactions = [...(initial.payment_transactions || [])];

  function latest(records: any[]): any {
    return [...records].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).pop() || null;
  }

  function storeWithComputed(st: any) {
    const storeId = st.id;
    const payments = licensePayments.filter((payment) => payment.store_id === storeId);
    const paid = payments.filter((payment) => payment.status === 'paid');
    const due = payments.filter((payment) => payment.status === 'due');
    const pricePaid = paid.reduce((total, payment) => total + (Number(payment.amount) || 0), 0);
    const amountDue = due.reduce((total, payment) => total + (Number(payment.amount) || 0), 0);
    const latestPayment = latest([...paid, ...due]);
    const latestLicense = latest(licenses.filter((license) => license.store_id === storeId));
    const productsCount = products.filter((product) => product.store_id === storeId).length;
    return {
      ...st,
      current_products_count: productsCount,
      price_paid: pricePaid,
      amount_due: amountDue,
      plan: latestPayment?.plan ?? 'decouverte',
      license_status: latestLicense?.status ?? null,
      referred_by_name: st.referral_discount_partner_name_snapshot ?? null,
      referral_discount_available: Number(st.referral_discount_eligible) === 1 && Number(st.referral_discount_used) === 0 ? 1 : 0,
      referral_code: referralCodes.find((code) => code.id === st.referred_by_code_id)?.code ?? null,
      referral_partner_name: referralPartners.find((partner) => partner.id === referralCodes.find((code) => code.id === st.referred_by_code_id)?.partner_id)?.name ?? null,
      referral_credit_status: referralCredits.filter((credit) => credit.referred_store_id === storeId).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).pop()?.status ?? null,
      referral_credit_due: referralCredits.filter((credit) => credit.referred_store_id === storeId && credit.status === 'due').reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0),
      referral_credit_paid: referralCredits.filter((credit) => credit.referred_store_id === storeId && credit.status === 'paid').reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0),
    };
  }


  function splitTopLevelCsv(listBody: string): string[] {
    const items: string[] = [];
    let current = '';
    let depth = 0;
    let inSingleQuote = false;
    let inDoubleQuote = false;

    for (let i = 0; i < listBody.length; i += 1) {
      const ch = listBody[i];
      const next = listBody[i + 1];

      if (inSingleQuote) {
        current += ch;
        if (ch === "'" && next === "'") {
          current += next;
          i += 1;
        } else if (ch === "'") {
          inSingleQuote = false;
        }
        continue;
      }
      if (inDoubleQuote) {
        current += ch;
        if (ch === '"') inDoubleQuote = false;
        continue;
      }
      if (ch === "'") {
        inSingleQuote = true;
        current += ch;
      } else if (ch === '"') {
        inDoubleQuote = true;
        current += ch;
      } else if (ch === '(') {
        depth += 1;
        current += ch;
      } else if (ch === ')') {
        depth -= 1;
        current += ch;
      } else if (ch === ',' && depth === 0) {
        items.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim().length > 0) {
      items.push(current.trim());
    }
    return items;
  }

  function extractBalancedParens(str: string, openIdx: number): { content: string; endIdx: number } | null {
    if (str[openIdx] !== '(') return null;
    let depth = 0;
    let inSingleQuote = false;
    let inDoubleQuote = false;

    for (let i = openIdx; i < str.length; i += 1) {
      const ch = str[i];
      const next = str[i + 1];

      if (inSingleQuote) {
        if (ch === "'" && next === "'") i += 1;
        else if (ch === "'") inSingleQuote = false;
        continue;
      }
      if (inDoubleQuote) {
        if (ch === '"') inDoubleQuote = false;
        continue;
      }
      if (ch === "'") inSingleQuote = true;
      else if (ch === '"') inDoubleQuote = true;
      else if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          return { content: str.slice(openIdx + 1, i), endIdx: i };
        }
      }
    }
    return null;
  }

  function countBindPlaceholders(sql: string): number {
    let count = 0;
    let inSingleQuote = false;
    let inDoubleQuote = false;

    for (let i = 0; i < sql.length; i += 1) {
      const ch = sql[i];
      const next = sql[i + 1];
      if (inSingleQuote) {
        if (ch === "'" && next === "'") i += 1;
        else if (ch === "'") inSingleQuote = false;
        continue;
      }
      if (inDoubleQuote) {
        if (ch === '"') inDoubleQuote = false;
        continue;
      }
      if (ch === "'") inSingleQuote = true;
      else if (ch === '"') inDoubleQuote = true;
      else if (ch === '?') count += 1;
    }
    return count;
  }

  function validateSqlArity(sql: string, params: any[]) {
    const expectedBinds = countBindPlaceholders(sql);
    if (expectedBinds !== params.length) {
      throw new Error(`D1_ERROR: expected ${expectedBinds} bind parameters, got ${params.length}`);
    }

    const insertMatch = sql.match(/insert\s+(?:or\s+\w+\s+)?into\s+[\w."`]+\s*\(/i);
    if (!insertMatch || insertMatch.index === undefined) return;

    const colsOpenIdx = insertMatch.index + insertMatch[0].length - 1;
    const colsGroup = extractBalancedParens(sql, colsOpenIdx);
    if (!colsGroup) return;

    const afterCols = sql.slice(colsGroup.endIdx + 1);
    const valuesMatch = afterCols.match(/^\s*values\s*\(/i);
    if (!valuesMatch) return;

    const valsOpenIdx = colsGroup.endIdx + 1 + valuesMatch[0].length - 1;
    const valsGroup = extractBalancedParens(sql, valsOpenIdx);
    if (!valsGroup) return;

    const columns = splitTopLevelCsv(colsGroup.content);
    const values = splitTopLevelCsv(valsGroup.content);
    if (columns.length !== values.length) {
      throw new Error(`D1_ERROR: ${values.length} values for ${columns.length} columns SQLITE_ERROR`);
    }
  }

  function createStatement(sql: string, params: any[] = []) {
    return {
      bind(...newParams: any[]) {
        return createStatement(sql, newParams);
      },
      async first() {
        validateSqlArity(sql, params);
        const norm = sql.toLowerCase().replace(/\s+/g, ' ');
        if (norm.includes('from auth_attempts where limiter_key')) {
          const key = params[0];
          return authAttempts.find((a) => a.limiter_key === key) || null;
        }
        if (norm.includes('from sessions where token_hash')) {
          const hash = params[0];
          return sessions.find((s) => s.token_hash === hash) || null;
        }
        if (norm.includes('from stores where lower(trim(name)) = lower(trim(?)) and is_active = 1')) {
          const nameToMatch = String(params[0] ?? '').trim().toLowerCase();
          return stores.find((s) => s.name && s.name.trim().toLowerCase() === nameToMatch && (s.is_active === 1 || s.is_active === true)) || null;
        }
        if (norm.includes('select id from stores where lower(trim(name)) = lower(trim(?))')) {
          const nameToMatch = String(params[0] ?? '').trim().toLowerCase();
          return stores.find((s) => s.name && s.name.trim().toLowerCase() === nameToMatch) || null;
        }
        if (
          norm.includes('from stores where license_key = ? or slug = ?') ||
          norm.includes('where lower(trim(name)) = lower(trim(?))')
        ) {
          const [idVal, slugVal, licKey, , phone1, phone2] = params;
          const searchNorm = String(idVal ?? '').trim().toLowerCase();
          return (
            stores.find(
              (s) =>
                (s.name && s.name.trim().toLowerCase() === searchNorm) ||
                (s.slug && s.slug.toLowerCase() === String(slugVal ?? '').toLowerCase()) ||
                (s.license_key && s.license_key === licKey) ||
                (phone1 && s.whatsapp_number === phone1) ||
                (phone2 && s.whatsapp_number === phone2),
            ) || null
          );
        }
        if (norm.includes('from stores where slug')) {
          const slug = params[0];
          return stores.find((s) => s.slug === slug) || null;
        }
        if (norm.includes('from stores where whatsapp_number')) {
          const phone = params[0];
          return stores.find((s) => s.whatsapp_number === phone) || null;
        }
        if (norm.includes('from referral_codes c') && norm.includes('join referral_partners p') && norm.includes('c.id = ?')) {
          const id = String(params[0] ?? '');
          const codeRow = referralCodes.find((item) => item.id === id);
          if (!codeRow) return null;
          const partner = referralPartners.find((item) => item.id === codeRow.partner_id);
          return {
            ...codeRow,
            partner_id: partner?.id ?? null,
            partner_name: partner?.name ?? null,
            partner_whatsapp: partner?.whatsapp ?? null,
            partner_email: partner?.email ?? null,
            partner_note: partner?.note ?? null,
            referrals_count: stores.filter((store) => store.referred_by_code_id === codeRow.id).length,
            credits_due: referralCredits
              .filter((credit) => credit.code_id === codeRow.id && credit.status === 'due')
              .reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0),
            credits_paid: referralCredits
              .filter((credit) => credit.code_id === codeRow.id && credit.status === 'paid')
              .reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0),
          };
        }
        if (norm.includes('from referral_codes c') && norm.includes('join referral_partners p') && norm.includes('where c.code = ?')) {
          const code = String(params[0] ?? '').trim().toUpperCase();
          const row = referralCodes.find((item) => String(item.code ?? '').toUpperCase() === code && item.status === 'active');
          if (!row) return null;
          const partner = referralPartners.find((item) => item.id === row.partner_id);
          return { id: row.id, name: partner?.name ?? null, partner_name: partner?.name ?? null };
        }
        if (norm.includes('from referral_codes c') && norm.includes('c.id = ?')) {
          const id = String(params[0] ?? '');
          const row = referralCodes.find((item) => item.id === id);
          if (!row) return null;
          return {
            code_id: row.id,
            id: row.id,
            partner_id: row.partner_id,
            commission_rate_pct: Number(row.commission_rate_pct) || 0,
          };
        }
        if (norm.includes('from referral_codes where code = ?')) {
          const code = String(params[0] ?? '').trim().toUpperCase();
          return referralCodes.find((item) => String(item.code ?? '').toUpperCase() === code) || null;
        }
        if (norm.includes('from referral_codes where id = ?')) {
          const id = String(params[0] ?? '');
          return referralCodes.find((item) => item.id === id) || null;
        }
        if (norm.includes('from referral_partners where id = ?')) {
          const id = String(params[0] ?? '');
          return referralPartners.find((item) => item.id === id) || null;
        }
        if (norm.includes('from license_payments where store_id = ? and status = \'paid\'')) {
          const storeId = params[0];
          return licensePayments.find((p) => p.store_id === storeId && p.status === 'paid') || null;
        }
        if (norm.includes('from stores where referred_by_code_id = ?') && norm.includes('count(*)')) {
          const codeId = params[0];
          return { total: stores.filter((s) => s.referred_by_code_id === codeId).length };
        }
        if (norm.includes('from referral_credits where code_id = ?') && norm.includes('credits_due')) {
          const codeId = params[0];
          const creditsDue = referralCredits
            .filter((c) => c.code_id === codeId && c.status === 'due')
            .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
          const creditsPaid = referralCredits
            .filter((c) => c.code_id === codeId && c.status === 'paid')
            .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
          return { credits_due: creditsDue, credits_paid: creditsPaid };
        }
        if (norm.includes('from referral_credits where referred_store_id')) {
          const referredId = params[0];
          if (norm.includes('as due') && norm.includes('as paid')) {
            const rows = referralCredits.filter((credit) => credit.referred_store_id === referredId);
            return {
              due: rows.filter((credit) => credit.status === 'due').reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0),
              paid: rows.filter((credit) => credit.status === 'paid').reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0),
            };
          }
          return referralCredits.find((credit) => credit.referred_store_id === referredId) || null;
        }
        if (norm.includes('from error_events')) {
          const since = String(params[0] ?? '');
          return {
            total: errorEvents.length,
            client: errorEvents.filter((item) => item.source === 'client').length,
            server: errorEvents.filter((item) => item.source === 'server').length,
            last_24h: errorEvents.filter((item) => String(item.created_at ?? '') >= since).length,
          };
        }
        if (norm.includes('from stores where license_key')) {
          const key = params[0];
          return stores.find((s) => s.license_key === key) || null;
        }
        if (norm.includes('from stores where id')) {
          const id = params[0];
          const st = stores.find((s) => s.id === id);
          return st ? storeWithComputed(st) : null;
        }
        if (norm.includes('select count(distinct store_id) as total from products')) {
          return { total: new Set(products.map((product) => product.store_id)).size };
        }
        if (norm.includes('select count(*) as total from stores')) {
          return { total: stores.length };
        }
        if (norm.includes('from products where store_id') && norm.includes('count(*)')) {
          const storeId = params[0];
          const count = products.filter((p) => p.store_id === storeId).length;
          return { total: count };
        }
        if (norm.includes('from categories where id = ? and store_id = ?')) {
          const [catId, storeId] = params;
          return categories.find((c) => c.id === catId && c.store_id === storeId) || null;
        }
        if (norm.includes('from stores s') && norm.includes('where s.id = ?')) {
          const id = params[0];
          const st = stores.find((s) => s.id === id);
          if (!st) return null;
          return storeWithComputed(st);
        }
        return null;
      },
      async all() {
        validateSqlArity(sql, params);
        const norm = sql.toLowerCase().replace(/\s+/g, ' ');
        if (norm.includes('from products where store_id = ?')) {
          const storeId = params[0];
          return { results: products.filter((p) => p.store_id === storeId) };
        }
        if (norm.includes('from categories where store_id = ?')) {
          const storeId = params[0];
          return { results: categories.filter((c) => c.store_id === storeId) };
        }
        if (norm.includes('from notifications n') && norm.includes('left join notification_reads')) {
          const storeId = params[0];
          const storeCreatedAt = stores.find((s) => s.id === storeId)?.created_at ?? '1970-01-01T00:00:00';
          const matched = notifications
            .filter((n) => n.store_id === storeId
              || (!n.store_id && String(n.created_at) >= String(storeCreatedAt)))
            .map((n) => ({
              ...n,
              is_read: Boolean(
                notificationReads.find(
                  (nr) => nr.notification_id === n.id && nr.store_id === storeId,
                ),
              ),
            }));
          return { results: matched };
        }
        if (norm.includes('from notifications n') && norm.includes('left join stores s')) {
          const matched = notifications.map((n) => {
            const st = stores.find((s) => s.id === n.store_id);
            return {
              ...n,
              store_name: st ? st.name : null,
            };
          });
          return { results: matched };
        }
        if (norm.includes('from referral_codes c') && norm.includes('join referral_partners p')) {
          const results = referralCodes.map((code) => {
            const partner = referralPartners.find((item) => item.id === code.partner_id);
            const referrals = stores.filter((store) => store.referred_by_code_id === code.id).length;
            const creditsDue = referralCredits
              .filter((credit) => credit.code_id === code.id && credit.status === 'due')
              .reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0);
            const creditsPaid = referralCredits
              .filter((credit) => credit.code_id === code.id && credit.status === 'paid')
              .reduce((sum, credit) => sum + (Number(credit.amount) || 0), 0);
            return {
              ...code,
              partner_id: partner?.id,
              partner_name: partner?.name ?? null,
              partner_whatsapp: partner?.whatsapp ?? null,
              partner_email: partner?.email ?? null,
              partner_note: partner?.note ?? null,
              referrals_count: referrals,
              credits_due: creditsDue,
              credits_paid: creditsPaid,
            };
          });
          return { results };
        }
        if (norm.includes('from stores where referred_by_code_id = ?')) {
          const codeId = params[0];
          return { results: stores.filter((store) => store.referred_by_code_id === codeId) };
        }
        if (norm.includes('from license_payments where store_id')) {
          const storeId = params[0];
          return {
            results: licensePayments
              .filter((payment) => payment.store_id === storeId)
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
          };
        }
        if (norm.includes('from referral_credits rc') && norm.includes('left join referral_codes')) {
          const storeId = params[0];
          return {
            results: referralCredits
              .filter((credit) => credit.referred_store_id === storeId)
              .map((credit) => ({
                ...credit,
                code: referralCodes.find((code) => code.id === credit.code_id)?.code ?? null,
              })),
          };
        }
        if (norm.includes('from payment_transactions where store_id')) {
          const storeId = params[0];
          return {
            results: paymentTransactions
              .filter((transaction) => transaction.store_id === storeId)
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
          };
        }
        if (norm.includes('from referral_credits rc') && norm.includes('left join stores')) {
          const codeId = params[0];
          return {
            results: referralCredits
              .filter((credit) => credit.code_id === codeId)
              .map((credit) => ({
                ...credit,
                store_name: stores.find((store) => store.id === credit.referred_store_id)?.name ?? null,
              })),
          };
        }
        if (norm.includes('from analytics_events') && norm.includes('group by day')) {
          const since = String(params[0] ?? '');
          const counts = new Map<string, { day: string; event: string; total: number }>();
          for (const item of analyticsEvents) {
            const createdAt = String(item.created_at ?? '');
            if (since && createdAt < since) continue;
            const day = createdAt.slice(0, 10);
            const event = String(item.event ?? '');
            const key = `${day}|${event}`;
            const entry = counts.get(key) ?? { day, event, total: 0 };
            entry.total += 1;
            counts.set(key, entry);
          }
          return { results: Array.from(counts.values()) };
        }
        if (norm.includes('from analytics_events') && norm.includes('group by')) {
          const groupByCampaign = norm.includes('group by campaign');
          const keyField = groupByCampaign ? 'campaign' : 'event';
          const source = groupByCampaign
            ? analyticsEvents.filter((item) => Boolean(item.campaign))
            : analyticsEvents;
          const counts = new Map<string, number>();
          for (const item of source) {
            const key = String(item[keyField] ?? '');
            if (!key) continue;
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          const results = Array.from(counts.entries()).map(([key, total]) =>
            groupByCampaign ? { campaign: key, total } : { event: key, total },
          );
          if (groupByCampaign) results.sort((a, b) => (b as any).total - (a as any).total);
          return { results };
        }
        if (norm.includes('from error_events')) {
          return {
            results: [...errorEvents].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
          };
        }
        if (norm.includes('from stores')) {
          return {
            results: stores.map((s) => storeWithComputed(s)),
          };
        }
        return { results: [] };
      },
      async run() {
        validateSqlArity(sql, params);
        const norm = sql.toLowerCase().replace(/\s+/g, ' ');
        if (norm.includes('insert into auth_attempts')) {
          const [key, failures, windowStart, blockedUntil] = params;
          const idx = authAttempts.findIndex((a) => a.limiter_key === key);
          const record = {
            limiter_key: key,
            failures,
            window_started_at: windowStart,
            blocked_until: blockedUntil,
          };
          if (idx >= 0) authAttempts[idx] = record;
          else authAttempts.push(record);
          return { success: true };
        }
        if (norm.includes('delete from auth_attempts')) {
          const key = params[0];
          const idx = authAttempts.findIndex((a) => a.limiter_key === key);
          if (idx >= 0) authAttempts.splice(idx, 1);
          return { success: true };
        }
        if (norm.includes('insert into sessions')) {
          const [tokenHash, scope, storeId, expiresAt, userAgent] = params;
          sessions.push({ token_hash: tokenHash, scope, store_id: storeId, expires_at: expiresAt, user_agent: userAgent });
          return { success: true };
        }
        if (norm.includes('delete from sessions where token_hash')) {
          const tokenHash = params[0];
          const idx = sessions.findIndex((s) => s.token_hash === tokenHash);
          if (idx >= 0) sessions.splice(idx, 1);
          return { success: true };
        }
        if (norm.includes('delete from sessions where store_id')) {
          const storeId = params[0];
          for (let idx = sessions.length - 1; idx >= 0; idx -= 1) {
            if (sessions[idx].store_id === storeId) sessions.splice(idx, 1);
          }
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into stores')) {
          const hasCountry = norm.includes('country');
          const hasPref = norm.includes('contact_preference');
          const hasReferredByCode = norm.includes('referred_by_code_id');
          const storeObj: any = {
            id: params[0],
            slug: params[1],
            name: params[2],
            whatsapp_number: params[3],
            phone_call: params[4],
            contact_preference: hasPref ? params[5] : 'whatsapp',
            contact_email: hasPref ? params[6] : null,
            country: hasCountry ? params[7] : 'Cameroun',
            city: hasCountry ? params[8] : (hasPref ? params[7] : params[5]),
            quarter: hasCountry ? params[9] : (hasPref ? params[8] : params[6]),
            license_key: hasCountry ? params[10] : (hasPref ? params[9] : params[7]),
            pin_code: hasCountry ? params[11] : (hasPref ? params[10] : params[8]),
            max_products: hasCountry ? params[12] : (hasPref ? params[11] : params[9]),
            expires_at: hasCountry ? params[13] : (hasPref ? params[12] : params[10]),
            referred_by_code_id: hasReferredByCode ? params[14] : null,
            referral_discount_eligible: hasReferredByCode ? Number(params[15]) || 0 : 0,
            referral_discount_code_snapshot: hasReferredByCode ? params[16] ?? null : null,
            referral_discount_partner_name_snapshot: hasReferredByCode ? params[17] ?? null : null,
            referral_discount_granted_at: hasReferredByCode ? params[18] ?? null : null,
            referral_discount_used: hasReferredByCode ? Number(params[15]) || 0 : 0,
            trial_ends_at: norm.includes('trial_ends_at')
              ? params[hasCountry ? 19 : hasPref ? 18 : 16] ?? null
              : null,
            referral_code: null,
            is_active: 1,
          };
          stores.push(storeObj);
          return { success: true };
        }
        if (norm.includes('update licenses set expires_at')) {
          const [expiresAt, maxProducts, duration, pricePaid, status, notes, storeId] = params;
          const st = stores.find((s) => s.id === storeId);
          if (st) st.expires_at = expiresAt;
          const matching = licenses.filter((license) => license.store_id === storeId);
          matching.forEach((license) => {
            license.expires_at = expiresAt;
            license.max_products = maxProducts;
            license.duration_months = duration;
            license.price_paid = pricePaid;
            license.status = status;
            license.notes = notes;
          });
          return { success: true, meta: { changes: matching.length ? 1 : 0 } };
        }
        if (norm.includes('update licenses set status')) {
          const [status, storeId] = params;
          licenses.filter((license) => license.store_id === storeId).forEach((license) => {
            license.status = status;
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('update licenses set max_products')) {
          const [maxProducts, storeId] = params;
          licenses.filter((license) => license.store_id === storeId).forEach((license) => {
            license.max_products = maxProducts;
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('update license_payments set status')) {
          licensePayments.filter((payment) => payment.store_id === params[1]).forEach((payment) => {
            if (payment.status === 'due') payment.status = 'cancelled';
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('delete from sessions where store_id')) {
          const idx = sessions.findIndex((session) => session.store_id === params[0]);
          if (idx >= 0) sessions.splice(idx, 1);
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into licenses')) {
          const [
            id,
            licenseKey,
            storeId,
            clientName,
            clientPhone,
            pricePaid,
            maxProducts,
            duration,
            expiresAt,
            status,
            notes,
          ] = params;
          licenses.push({
            id,
            license_key: licenseKey,
            store_id: storeId,
            client_name: clientName,
            client_phone: clientPhone,
            price_paid: Number(pricePaid) || 0,
            max_products: Number(maxProducts) || 0,
            duration_months: Number(duration) || 12,
            starts_at: new Date().toISOString(),
            expires_at: expiresAt,
            status,
            notes,
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into license_payments')) {
          const literalStatus = norm.includes("'paid'")
            ? 'paid'
            : norm.includes("'due'")
              ? 'due'
              : norm.includes("'cancelled'")
                ? 'cancelled'
                : null;
          const [id, storeId, licenseKey, plan, months, amount, statusOrNote, note] = params;
          licensePayments.push({
            id,
            store_id: storeId,
            license_key: licenseKey,
            plan,
            months: Number(months) || 12,
            amount: Number(amount) || 0,
            status: literalStatus ?? statusOrNote,
            note: literalStatus ? statusOrNote : note,
            created_at: new Date().toISOString(),
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into analytics_events')) {
          const [id, event, storeRef, campaign, createdAt] = params;
          analyticsEvents.push({
            id,
            event,
            store_ref: storeRef,
            campaign,
            created_at: createdAt,
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into products')) {
          const prodObj: any = {
            id: params[0],
            store_id: params[1],
            category_id: params[2],
            name: params[3],
            description: params[4],
            price: params[5],
            image_url: params[6],
            images: params[7] ?? null,
            is_available: params[8],
            restock_date: params[9],
            is_featured: params[10],
            sort_order: params[11],
          };
          products.push(prodObj);
          return { success: true };
        }
        if (norm.includes('update products set')) {
          return { success: true };
        }
        if (norm.includes('delete from products where id = ? and store_id = ?')) {
          const [id, storeId] = params;
          const idx = products.findIndex((p) => p.id === id && p.store_id === storeId);
          if (idx >= 0) products.splice(idx, 1);
          return { success: true };
        }
        if (norm.includes('update stores set max_products')) {
          const [max, id] = params;
          const st = stores.find((s) => s.id === id);
          if (st) st.max_products = max;
          return { success: true };
        }
        if (norm.includes('update stores set pin_code')) {
          const [pinHash, id] = params;
          const st = stores.find((s) => s.id === id);
          if (st) st.pin_code = pinHash;
          return { success: true };
        }
        if (norm.includes('update stores set expires_at = ?, max_products')) {
          const expiresAt = params[0];
          const maxProducts = params[1];
          const id = params[params.length - 1];
          const st = stores.find((s) => s.id === id);
          if (st) {
            st.expires_at = expiresAt;
            st.max_products = maxProducts;
            if (norm.includes('referral_discount_used')) {
              st.referral_discount_used = params[2];
            }
          }
          return { success: true };
        }
        if (norm.includes('update stores set expires_at')) {
          const [expiresAt, id] = params;
          const st = stores.find((s) => s.id === id);
          if (st) st.expires_at = expiresAt;
          return { success: true };
        }
        if (norm.includes('update stores set is_active')) {
          const [active, id] = params;
          const st = stores.find((s) => s.id === id);
          if (st) st.is_active = active;
          return { success: true };
        }
        if (norm.includes('insert into referral_partners')) {
          const [id, name, whatsapp, email, note] = params;
          referralPartners.push({ id, name, whatsapp: whatsapp ?? null, email: email ?? null, note: note ?? null, created_at: new Date().toISOString() });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into referral_codes')) {
          const [id, code, partnerId, rate, status, origin] = params;
          referralCodes.push({ id, code, partner_id: partnerId, commission_rate_pct: Number(rate) || 0, status: status ?? 'active', origin: origin ?? 'external', created_at: new Date().toISOString() });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('update referral_codes') && norm.includes('commission_rate_pct')) {
          const [rate, id] = params;
          const code = referralCodes.find((item) => item.id === id);
          if (code) code.commission_rate_pct = Number(rate) || 0;
          return { success: true, meta: { changes: code ? 1 : 0 } };
        }
        if (norm.includes('update referral_codes') && norm.includes('status')) {
          const [status, id] = params;
          const code = referralCodes.find((item) => item.id === id);
          if (code) code.status = status;
          return { success: true, meta: { changes: code ? 1 : 0 } };
        }
        if (norm.includes('update referral_partners')) {
          const [name, whatsapp, email, note, id] = params;
          const partner = referralPartners.find((item) => item.id === id);
          if (partner) Object.assign(partner, { name, whatsapp, email, note });
          return { success: true, meta: { changes: partner ? 1 : 0 } };
        }
        if (norm.includes('delete from referral_credits') && norm.includes('code_id')) {
          const codeId = params[0];
          let changes = 0;
          for (let idx = referralCredits.length - 1; idx >= 0; idx -= 1) {
            if (referralCredits[idx].code_id === codeId) {
              referralCredits.splice(idx, 1);
              changes += 1;
            }
          }
          return { success: true, meta: { changes } };
        }
        if (norm.includes('update referral_credits set referred_store_id = null')) {
          const storeId = params[0];
          let changes = 0;
          referralCredits.forEach((credit) => {
            if (credit.referred_store_id === storeId) {
              credit.referred_store_id = null;
              changes += 1;
            }
          });
          return { success: true, meta: { changes } };
        }
        if (norm.includes('update referral_credits set referrer_store_id = null')) {
          const storeId = params[0];
          let changes = 0;
          referralCredits.forEach((credit) => {
            if (credit.referrer_store_id === storeId) {
              credit.referrer_store_id = null;
              changes += 1;
            }
          });
          return { success: true, meta: { changes } };
        }
        if (norm.includes('update stores set referred_by_store_id = null')) {
          const storeId = params[0];
          let changes = 0;
          stores.forEach((st) => {
            if (st.referred_by_store_id === storeId) {
              st.referred_by_store_id = null;
              changes += 1;
            }
          });
          return { success: true, meta: { changes } };
        }
        if (norm.includes('delete from stores where id = ?')) {
          const id = params[0];
          const idx = stores.findIndex((item) => item.id === id);
          if (idx >= 0) stores.splice(idx, 1);
          return { success: true, meta: { changes: idx >= 0 ? 1 : 0 } };
        }
        if (norm.includes('update stores set referred_by_code_id = null')) {
          const codeId = params[0];
          let changes = 0;
          stores.forEach((st) => {
            if (st.referred_by_code_id === codeId) {
              st.referred_by_code_id = null;
              changes += 1;
            }
          });
          return { success: true, meta: { changes } };
        }
        if (norm.includes('delete from referral_codes')) {
          const id = params[0];
          const idx = referralCodes.findIndex((item) => item.id === id);
          if (idx >= 0) referralCodes.splice(idx, 1);
          return { success: true, meta: { changes: idx >= 0 ? 1 : 0 } };
        }
        if (norm.includes('delete from referral_partners')) {
          const id = params[0];
          const idx = referralPartners.findIndex((item) => item.id === id);
          if (idx >= 0) referralPartners.splice(idx, 1);
          return { success: true, meta: { changes: idx >= 0 ? 1 : 0 } };
        }
        if (norm.includes('insert into referral_credits')) {
          const [id, codeId, partnerId, referredStoreId, amount, rate, note] = params;
          referralCredits.push({
            id,
            code_id: codeId,
            partner_id: partnerId,
            referred_store_id: referredStoreId,
            referrer_store_id: null,
            payment_id: null,
            amount: Number(amount) || 0,
            commission_rate_pct: Number(rate) || 0,
            status: 'due',
            note,
            created_at: new Date().toISOString(),
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('update referral_credits') && norm.includes("status = 'paid'")) {
          const codeId = params[0];
          let changes = 0;
          referralCredits.forEach((credit) => {
            if (credit.code_id === codeId && credit.status === 'due') {
              credit.status = 'paid';
              changes += 1;
            }
          });
          return { success: true, meta: { changes } };
        }
        if (norm.includes('insert into error_events')) {
          const [id, source, message, stack, url, userAgent, storeId, release] = params;
          errorEvents.push({
            id, source, message, stack, url,
            user_agent: userAgent,
            store_id: storeId,
            release,
            created_at: new Date().toISOString(),
          });
          return { success: true, meta: { changes: 1 } };
        }
        if (norm.includes('insert into notifications')) {
          const [id, storeId, title, message, type, linkUrl] = params;
          notifications.push({ id, store_id: storeId, title, message, type, link_url: linkUrl, created_at: new Date().toISOString() });
          return { success: true };
        }
        if (norm.includes('insert into notification_reads')) {
          const [id, notifId, storeId] = params;
          notificationReads.push({ id, notification_id: notifId, store_id: storeId, read_at: new Date().toISOString() });
          return { success: true };
        }
        return { success: true, meta: { changes: 1 } };
      },
    };
  }

  const db = {
    stores,
    licenses,
    categories,
    sessions,
    authAttempts,
    products,
    notifications,
    notificationReads,
    licensePayments,
    analyticsEvents,
    referralCredits,
    referralPartners,
    referralCodes,
    errorEvents,
    paymentTransactions,
    prepare(sql: string) {
      return createStatement(sql);
    },
    async batch(statements: any[]) {
      for (const stmt of statements) {
        await stmt.run();
      }
      return statements.map(() => ({ success: true }));
    },
  };

  return db;
}
