import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = resolve(root, 'node_modules/.bin/wrangler');
const database = 'vitrine_express_db';
const args = process.argv.slice(2);
const isRemote = args.includes('--remote');
const isLocal = args.includes('--local');

if (isRemote === isLocal) {
  console.error('Usage: node scripts/migrate-d1.mjs --local|--remote');
  process.exit(1);
}

const scopeFlag = isRemote ? '--remote' : '--local';

// --persist-to (optionnel, local uniquement) permet de verifier une migration
// sur une base D1 locale isolee sans toucher a la base de developpement.
const persistInline = args.find((arg) => arg.startsWith('--persist-to='));
const persistIndex = args.indexOf('--persist-to');
const persistTo = persistInline
  ? persistInline.slice('--persist-to='.length)
  : persistIndex >= 0 ? args[persistIndex + 1] : null;

if (persistTo && isRemote) {
  console.error('--persist-to est incompatible avec --remote');
  process.exit(1);
}
if ((persistIndex >= 0 && !persistTo) || (persistInline && !persistTo)) {
  console.error('--persist-to necessite un repertoire');
  process.exit(1);
}

function execute(args) {
  const output = execFileSync(
    wrangler,
    ['d1', 'execute', database, scopeFlag, '--json', ...(persistTo ? ['--persist-to', persistTo] : []), ...args],
    { cwd: root, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
  const start = output.indexOf('[');
  const end = output.lastIndexOf(']');
  if (start < 0 || end < start) return [];
  return JSON.parse(output.slice(start, end + 1));
}

function runSql(command) {
  return execute(['--command', command]);
}

// Un fichier SQL commence par un commentaire '--' : passe par --file pour ne
// pas etre interprete comme un flag par le parseur CLI de Wrangler.
function runFile(file) {
  return execute(['--file', file]);
}

function rows(sql) {
  const [batch] = runSql(sql);
  return batch?.results ?? [];
}

function markApplied(id) {
  runSql(`INSERT OR IGNORE INTO schema_migrations (id) VALUES ('${id}')`);
}

// --- Helpers de la migration 0005 -----------------------------------------
const RESERVED_CODES = new Set(['VIP237', 'PROMO10', 'EXPRESS', 'LANCEMENT', 'DOUALA', 'YAOUNDE']);
const SAFE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[A-Z0-9]{4,16}$/;

function sqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function normalizeCode(value) {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

// Deterministe : la meme graine produit toujours le meme code, condition
// indispensable a l'idempotence du backfill. Aucun Math.random.
function deterministicReplacementCode(seed) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix = SAFE_ALPHABET[hash % SAFE_ALPHABET.length] + suffix;
    hash = Math.floor(hash / SAFE_ALPHABET.length);
  }
  return `REF${suffix}`;
}

function count(sql) {
  return rows(sql)[0]?.total ?? 0;
}

runSql('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)');

const applied = new Set(rows('SELECT id FROM schema_migrations').map((row) => row.id));

const migrations = [
  {
    id: '0001_store_contact_columns',
    run() {
      const columns = new Set(rows("SELECT name FROM pragma_table_info('stores')").map((row) => row.name));
      const definitions = {
        contact_preference: "TEXT DEFAULT 'whatsapp'",
        contact_email: 'TEXT',
        country: "TEXT DEFAULT 'Cameroun'",
      };

      for (const [column, definition] of Object.entries(definitions)) {
        if (!columns.has(column)) {
          runSql(`ALTER TABLE stores ADD COLUMN ${column} ${definition}`);
          console.info(`[migrate:${scopeFlag}] added stores.${column}`);
        }
      }

      runSql("UPDATE stores SET whatsapp_number = '237681610040', phone_call = '+237 681 61 00 40' WHERE id = 'store_demo_1'");
    },
  },
  {
    id: '0002_analytics_events',
    run() {
      runSql(`CREATE TABLE IF NOT EXISTS analytics_events (
        id TEXT PRIMARY KEY,
        event TEXT NOT NULL,
        store_ref TEXT,
        campaign TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`);
      runSql('CREATE INDEX IF NOT EXISTS idx_analytics_events_event ON analytics_events(event)');
      runSql('CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at)');
    },
  },
  {
    id: '0003_niche_demo_stores',
    run() {
      const sql = readFileSync(resolve(root, 'migrations/0003_niche_demo_stores.sql'), 'utf8');
      runSql(sql);
    },
  },
  {
    id: '0004_referral_program',
    run() {
      const columns = new Set(rows("SELECT name FROM pragma_table_info('stores')").map((row) => row.name));
      if (!columns.has('referral_code')) {
        runSql('ALTER TABLE stores ADD COLUMN referral_code TEXT');
        console.info(`[migrate:${scopeFlag}] added stores.referral_code`);
      }
      if (!columns.has('referred_by_store_id')) {
        runSql('ALTER TABLE stores ADD COLUMN referred_by_store_id TEXT');
        console.info(`[migrate:${scopeFlag}] added stores.referred_by_store_id`);
      }

      runSql('CREATE UNIQUE INDEX IF NOT EXISTS idx_stores_referral_code ON stores(referral_code)');
      runSql('CREATE INDEX IF NOT EXISTS idx_stores_referred_by ON stores(referred_by_store_id)');
      runSql(`CREATE TABLE IF NOT EXISTS referral_credits (
        id TEXT PRIMARY KEY,
        referrer_store_id TEXT NOT NULL,
        referred_store_id TEXT NOT NULL,
        payment_id TEXT,
        amount INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'due',
        note TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (referrer_store_id) REFERENCES stores(id) ON DELETE CASCADE,
        FOREIGN KEY (referred_store_id) REFERENCES stores(id) ON DELETE CASCADE
      )`);
      runSql('CREATE INDEX IF NOT EXISTS idx_referral_credits_referrer ON referral_credits(referrer_store_id, status)');
      runSql('CREATE INDEX IF NOT EXISTS idx_referral_credits_referred ON referral_credits(referred_store_id)');
    },
  },
  {
    id: '0005_partner_referral_codes',
    run() {
      const report = {
        codesCreated: 0,
        codesDisabledBySuspension: 0,
        filleulsReattached: 0,
        creditsReattached: 0,
        anomalies: [],
      };

      // --- Etape 1 : reconstruction de referral_credits ------------------
      // D1/SQLite ne supporte pas ADD COLUMN IF NOT EXISTS. On verifie le
      // pragma avant ; si code_id existe deja, l'etape est sautee (2e run).
      const creditColumns = new Set(rows("SELECT name FROM pragma_table_info('referral_credits')").map((row) => row.name));
      if (!creditColumns.has('code_id')) {
        // Les indexes legacy sont retires avant le rename puis recrees par le
        // fichier SQL, pour eviter tout conflit de nom apres le DROP.
        runSql('DROP INDEX IF EXISTS idx_referral_credits_referrer');
        runSql('DROP INDEX IF EXISTS idx_referral_credits_referred');
        runSql('ALTER TABLE referral_credits RENAME TO referral_credits_legacy_0004');
        // Les FK legacy sont conservees : suppression en cascade des boutiques
        // inchangee pendant la transition (QO-07). referrer_store_id devient
        // nullable pour accepter un partenaire sans boutique.
        runSql(`CREATE TABLE referral_credits (
            id TEXT PRIMARY KEY,
            code_id TEXT,
            partner_id TEXT,
            referred_store_id TEXT,
            referrer_store_id TEXT,           -- LEGACY, ignore par l'applicatif apres 0005
            payment_id TEXT,
            amount INTEGER NOT NULL DEFAULT 0,
            commission_rate_pct INTEGER NOT NULL DEFAULT 10 CHECK (commission_rate_pct BETWEEN 0 AND 50),
            status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due','paid','cancelled')),
            note TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (referrer_store_id) REFERENCES stores(id) ON DELETE CASCADE,
            FOREIGN KEY (referred_store_id) REFERENCES stores(id) ON DELETE CASCADE
        )`);
        runSql(`INSERT INTO referral_credits
            (id, referrer_store_id, referred_store_id, payment_id, amount, status, note, created_at, code_id, partner_id, commission_rate_pct)
            SELECT id, referrer_store_id, referred_store_id, payment_id, amount, status, note, created_at, NULL, NULL, 10
            FROM referral_credits_legacy_0004`);
        runSql('DROP TABLE referral_credits_legacy_0004');
        console.info(`[migrate:${scopeFlag}] rebuilt referral_credits (all rows preserved, rate fixed at 10)`);
      }

      // --- Etape 2 : 6 colonnes stores, verifiees une par une ------------
      const storeColumns = new Set(rows("SELECT name FROM pragma_table_info('stores')").map((row) => row.name));
      const storeDefinitions = {
        referred_by_code_id: 'TEXT',
        referral_discount_eligible: 'INTEGER NOT NULL DEFAULT 0',
        referral_discount_code_snapshot: 'TEXT',
        referral_discount_partner_name_snapshot: 'TEXT',
        referral_discount_granted_at: 'TEXT',
        referral_discount_used: 'INTEGER NOT NULL DEFAULT 0',
      };
      for (const [column, definition] of Object.entries(storeDefinitions)) {
        if (!storeColumns.has(column)) {
          runSql(`ALTER TABLE stores ADD COLUMN ${column} ${definition}`);
          console.info(`[migrate:${scopeFlag}] added stores.${column}`);
        }
      }

      // --- Etape 3 : DDL cible (tables + indexes) ------------------------
      runFile(resolve(root, 'migrations/0005_partner_referral_codes.sql'));

      // --- Etape 4 : backfill pilote par le runner -----------------------
      const beforeFilleuls = count('SELECT COUNT(*) AS total FROM stores WHERE referred_by_code_id IS NOT NULL');
      const beforeCredits = count('SELECT COUNT(*) AS total FROM referral_credits WHERE code_id IS NOT NULL');

      const legacyRows = rows("SELECT id, name, referral_code, is_active FROM stores WHERE referral_code IS NOT NULL AND TRIM(referral_code) <> ''");
      const codeToCarrier = new Map();  // code effectif -> porteuse retenue (MIN(id))
      const carrierToCode = new Map();  // id porteuse -> code effectif

      // Codes de remplacement : derivation stable de l'identifiant technique.
      // Un code deja backfillé (origin='legacy') est accepte : la 2e execution
      // retombe exactement sur le meme code. Aucune donnee personnelle.
      const generateUniqueCode = (seed) => {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const candidate = deterministicReplacementCode(attempt === 0 ? seed : `${seed}#${attempt}`);
          if (codeToCarrier.has(candidate)) continue;
          const existing = rows(`SELECT origin FROM referral_codes WHERE code = ${sqlValue(candidate)} LIMIT 1`)[0];
          if (existing && existing.origin !== 'legacy') continue;
          return candidate;
        }
        return null;
      };

      for (const row of legacyRows) {
        const normalized = normalizeCode(row.referral_code);
        let effectiveCode = normalized;
        let anomalyReason = null;

        if (!CODE_PATTERN.test(normalized)) {
          effectiveCode = generateUniqueCode(String(row.id));
          anomalyReason = 'format_invalide';
        } else if (RESERVED_CODES.has(normalized)) {
          effectiveCode = generateUniqueCode(String(row.id));
          anomalyReason = 'code_reserve';
        }

        if (!effectiveCode) {
          report.anomalies.push({ kind: 'replacement_failed', storeId: row.id, reason: '8_tentatives_epuisees' });
          continue;
        }
        if (anomalyReason) {
          report.anomalies.push({ kind: anomalyReason, storeId: row.id, replacementCode: effectiveCode });
        }

        const carrier = { id: row.id, name: row.name, isActive: row.is_active };
        const previous = codeToCarrier.get(effectiveCode);
        // CA-009-9 : porteuse retenue = id lexicographiquement minimal.
        const retainedId = !previous || row.id < previous.id ? row.id : previous.id;
        if (previous) {
          report.anomalies.push({ kind: 'code_duplique', storeId: row.id, canonicalStoreId: retainedId });
        }
        if (retainedId === row.id) codeToCarrier.set(effectiveCode, carrier);
        // Les porteuses elles-memes filleules sont traitees independamment.
        carrierToCode.set(row.id, effectiveCode);
      }

      // Un seul partenaire et un seul code par valeur unique. Le statut est
      // fige ici (QO-04) : INSERT OR IGNORE garantit qu'il n'est jamais
      // recalcule, meme si la boutique est suspendue plus tard.
      for (const [code, carrier] of codeToCarrier) {
        const codeId = `rcode_lgc_${code}`;
        const partnerId = `rpart_lgc_${code}`;
        const existing = rows(`SELECT id FROM referral_codes WHERE id = ${sqlValue(codeId)} LIMIT 1`).length > 0;
        if (existing) continue;

        const partnerName = String(carrier.name ?? '').trim().slice(0, 80) || 'Partenaire legacy';
        const status = Number(carrier.isActive) === 1 ? 'active' : 'disabled';
        runSql(`INSERT OR IGNORE INTO referral_partners (id, name, whatsapp, email, note) VALUES (${sqlValue(partnerId)}, ${sqlValue(partnerName)}, NULL, NULL, NULL)`);
        runSql(`INSERT OR IGNORE INTO referral_codes (id, code, partner_id, commission_rate_pct, status, origin) VALUES (${sqlValue(codeId)}, ${sqlValue(code)}, ${sqlValue(partnerId)}, 10, ${sqlValue(status)}, 'legacy')`);
        report.codesCreated += 1;
        if (status === 'disabled') report.codesDisabledBySuspension += 1;
      }

      const carrierIds = [...carrierToCode.keys()];
      for (let offset = 0; offset < carrierIds.length; offset += 400) {
        const chunk = carrierIds.slice(offset, offset + 400);
        const inClause = chunk.map(sqlValue).join(', ');

        // Rattachement des filleuls + instantanes de reduction (QO-03).
        const filleuls = rows(`SELECT id, referred_by_store_id, created_at FROM stores WHERE referred_by_store_id IN (${inClause})`);
        for (const filleul of filleuls) {
          const code = carrierToCode.get(filleul.referred_by_store_id);
          if (!code) continue;
          const partnerName = String(codeToCarrier.get(code)?.name ?? '').trim().slice(0, 80) || 'Partenaire legacy';
          const hasCredit = rows(`SELECT 1 AS hit FROM referral_credits WHERE referred_store_id = ${sqlValue(filleul.id)} LIMIT 1`).length > 0;
          const hasPaidPayment = rows(`SELECT 1 AS hit FROM license_payments WHERE store_id = ${sqlValue(filleul.id)} AND status = 'paid' LIMIT 1`).length > 0;
          const used = hasCredit || hasPaidPayment ? 1 : 0;
          runSql(`UPDATE stores SET
              referred_by_code_id = ${sqlValue(`rcode_lgc_${code}`)},
              referral_discount_eligible = 1,
              referral_discount_code_snapshot = ${sqlValue(code)},
              referral_discount_partner_name_snapshot = ${sqlValue(partnerName)},
              referral_discount_granted_at = COALESCE(${sqlValue(filleul.created_at)}, CURRENT_TIMESTAMP),
              referral_discount_used = ${used},
              updated_at = CURRENT_TIMESTAMP
              WHERE id = ${sqlValue(filleul.id)} AND referred_by_code_id IS NULL`);
        }

        // Rattachement des credits : amount et status restent intacts (QO-02).
        const credits = rows(`SELECT id, referrer_store_id FROM referral_credits WHERE referrer_store_id IN (${inClause})`);
        for (const credit of credits) {
          const code = carrierToCode.get(credit.referrer_store_id);
          if (!code) continue;
          runSql(`UPDATE referral_credits SET code_id = ${sqlValue(`rcode_lgc_${code}`)}, partner_id = ${sqlValue(`rpart_lgc_${code}`)} WHERE id = ${sqlValue(credit.id)} AND code_id IS NULL`);
        }
      }

      report.filleulsReattached = count('SELECT COUNT(*) AS total FROM stores WHERE referred_by_code_id IS NOT NULL') - beforeFilleuls;
      report.creditsReattached = count('SELECT COUNT(*) AS total FROM referral_credits WHERE code_id IS NOT NULL') - beforeCredits;
      // Rapport technique seul : jamais de nom, telephone, email ou PIN.
      console.info(`[migrate:${scopeFlag}] 0005 backfill ${JSON.stringify(report)}`);
    },
  },
];

for (const migration of migrations) {
  if (applied.has(migration.id)) {
    console.info(`[migrate:${scopeFlag}] skip ${migration.id} (already applied)`);
    continue;
  }
  migration.run();
  markApplied(migration.id);
  console.info(`[migrate:${scopeFlag}] applied ${migration.id}`);
}
