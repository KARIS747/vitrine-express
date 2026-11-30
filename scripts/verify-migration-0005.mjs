// Verification locale de la migration 0005 — base D1 isolee, aucune ecriture remote.
// Donnees synthetiques (identifiants techniques, pas de donnee personnelle).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = resolve(root, 'node_modules/.bin/wrangler');
const database = 'vitrine_express_db';
const sandbox = '/tmp/opencode';
if (!existsSync(sandbox)) mkdirSync(sandbox, { recursive: true });
const persistTo = mkdtempSync(resolve(sandbox, 'vitrine-0005-'));

const failures = [];
function check(ok, message) {
  if (ok) console.info(`OK   ${message}`);
  else {
    console.error(`ECHEC ${message}`);
    failures.push(message);
  }
}

function d1(command) {
  const output = execFileSync(
    wrangler,
    ['d1', 'execute', database, '--local', '--json', '--persist-to', persistTo, '--command', command],
    { cwd: root, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
  const start = output.indexOf('[');
  const end = output.lastIndexOf(']');
  if (start < 0 || end < start) return [];
  return JSON.parse(output.slice(start, end + 1));
}

function q(sql) {
  const [batch] = d1(sql);
  return batch?.results ?? [];
}

function scalar(sql) {
  const row = q(sql)[0];
  return row ? Object.values(row)[0] : null;
}

function migrate() {
  return execFileSync(
    process.execPath,
    [resolve(root, 'scripts/migrate-d1.mjs'), '--local', `--persist-to=${persistTo}`],
    { cwd: root, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
}

function reportOf(output) {
  const match = output.match(/0005 backfill (\{.*\})/);
  if (!match) throw new Error('rapport 0005 absent');
  return JSON.parse(match[1]);
}

function snapshot() {
  return {
    filleuls: scalar('SELECT COUNT(*) AS n FROM stores WHERE referred_by_store_id IS NOT NULL'),
    credits: scalar('SELECT COUNT(*) AS n FROM referral_credits'),
    due: scalar("SELECT COALESCE(SUM(amount),0) AS n FROM referral_credits WHERE status='due'"),
    paid: scalar("SELECT COALESCE(SUM(amount),0) AS n FROM referral_credits WHERE status='paid'"),
    rows: q('SELECT id, amount, status FROM referral_credits ORDER BY id')
      .map((row) => `${row.id}:${row.amount}:${row.status}`)
      .join('|'),
  };
}

const LEGACY_SCHEMA = `
CREATE TABLE stores (
    id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    whatsapp_number TEXT NOT NULL, license_key TEXT UNIQUE NOT NULL,
    pin_code TEXT NOT NULL, expires_at TEXT NOT NULL, is_active INTEGER DEFAULT 1,
    referral_code TEXT, referred_by_store_id TEXT,
    contact_preference TEXT DEFAULT 'whatsapp', contact_email TEXT,
    country TEXT DEFAULT 'Cameroun',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_stores_referral_code ON stores(referral_code);
CREATE INDEX IF NOT EXISTS idx_stores_referred_by ON stores(referred_by_store_id);
CREATE TABLE license_payments (
    id TEXT PRIMARY KEY, store_id TEXT NOT NULL, license_key TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'decouverte', amount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'paid', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE referral_credits (
    id TEXT PRIMARY KEY, referrer_store_id TEXT NOT NULL, referred_store_id TEXT NOT NULL,
    payment_id TEXT, amount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'due', note TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_referral_credits_referrer ON referral_credits(referrer_store_id, status);
CREATE INDEX IF NOT EXISTS idx_referral_credits_referred ON referral_credits(referred_store_id);
CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT OR IGNORE INTO schema_migrations (id) VALUES
    ('0001_store_contact_columns'), ('0002_analytics_events'),
    ('0003_niche_demo_stores'), ('0004_referral_program');
`;

const FIXTURES = `
INSERT INTO stores (id, slug, name, whatsapp_number, license_key, pin_code, expires_at, is_active, referral_code, referred_by_store_id, created_at) VALUES
 ('vp_a','vp-a','Porteuse A','237600000001','LIC-A','0000','2027-01-01T00:00:00Z',1,' partner1 ',NULL,'2026-01-01T00:00:00Z'),
 ('vp_b','vp-b','Porteuse B','237600000002','LIC-B','0001','2027-01-01T00:00:00Z',0,'PARTNER2',NULL,'2026-01-02T00:00:00Z'),
 ('vp_c','vp-c','Porteuse C','237600000003','LIC-C','0002','2027-01-01T00:00:00Z',1,' dupcode1 ',NULL,'2026-01-03T00:00:00Z'),
 ('vp_d','vp-d','Porteuse D','237600000004','LIC-D','0003','2027-01-01T00:00:00Z',1,'DUPCODE1',NULL,'2026-01-04T00:00:00Z'),
 ('vp_e','vp-e','Porteuse E','237600000005','LIC-E','0004','2027-01-01T00:00:00Z',1,'ab-c',NULL,'2026-01-05T00:00:00Z'),
 ('vp_f','vp-f','Porteuse F','237600000006','LIC-F','0005','2027-01-01T00:00:00Z',1,'VIP237',NULL,'2026-01-06T00:00:00Z'),
 ('vp_g','vp-g','Filleul G','237600000007','LIC-G','0006','2027-01-01T00:00:00Z',1,NULL,'vp_a','2026-01-07T00:00:00Z'),
 ('vp_h','vp-h','Filleul H','237600000008','LIC-H','0007','2027-01-01T00:00:00Z',1,NULL,'vp_a','2026-01-08T00:00:00Z'),
 ('vp_i','vp-i','Filleul I','237600000009','LIC-I','0008','2027-01-01T00:00:00Z',1,NULL,'vp_a','2026-01-09T00:00:00Z'),
 ('vp_j','vp-j','Filleul J','237600000010','LIC-J','0009','2027-01-01T00:00:00Z',1,NULL,'vp_c','2026-01-10T00:00:00Z'),
 ('vp_k','vp-k','Porteuse K','237600000011','LIC-K','0010','2027-01-01T00:00:00Z',1,'PARTNER3','vp_a','2026-01-11T00:00:00Z');
INSERT INTO license_payments (id, store_id, license_key, amount, status) VALUES
 ('pay_1','vp_h','LIC-H',5000,'paid');
INSERT INTO referral_credits (id, referrer_store_id, referred_store_id, amount, status, note, created_at) VALUES
 ('cr_1','vp_a','vp_g',500,'paid','Commission legacy 1','2026-02-01T00:00:00Z'),
 ('cr_2','vp_a','vp_i',300,'due','Commission legacy 2','2026-02-02T00:00:00Z'),
 ('cr_3','vp_c','vp_j',200,'due','Commission legacy 3','2026-02-03T00:00:00Z'),
 ('cr_4','vp_g','vp_g',100,'paid','Commission hors porteuse','2026-02-04T00:00:00Z');
`;

try {
  d1(LEGACY_SCHEMA);
  d1(FIXTURES);
  const before = snapshot();

  const out1 = migrate();
  const report1 = reportOf(out1);
  const after1 = snapshot();

  console.info(`\nRapport 1 : ${JSON.stringify(report1)}`);
  check(report1.codesCreated === 6, '6 codes uniques crees (dont 2 de remplacement)');
  check(report1.codesDisabledBySuspension === 1, '1 code desactive par suspension initiale (QO-04)');
  check(report1.filleulsReattached === 5, '5 filleuls rattaches');
  check(report1.creditsReattached === 3, '3 credits rattaches (hors credit sans porteuse)');
  check(after1.filleuls === before.filleuls && after1.credits === before.credits, 'aucune ligne perdue lors de la reconstruction');
  check(after1.due === before.due && after1.paid === before.paid && after1.rows === before.rows, 'amount/status de tous les credits preservés');

  check(scalar("SELECT status FROM referral_codes WHERE code='PARTNER1'") === 'active', 'code normalise depuis minuscules/espaces');
  check(scalar("SELECT status FROM referral_codes WHERE code='PARTNER2'") === 'disabled', 'statut legacy fige depuis is_active=0');
  check(scalar("SELECT COUNT(*) AS n FROM referral_codes WHERE origin='legacy' AND commission_rate_pct<>10") === 0, 'taux 10 sur tous les codes legacy (QO-01)');
  check(scalar("SELECT COUNT(*) AS n FROM referral_codes WHERE length(code)<4 OR length(code)>16 OR code GLOB '*[^A-Z0-9]*'") === 0, 'tous les codes respectent le format');
  check(scalar('SELECT COUNT(*) AS n FROM (SELECT code FROM referral_codes GROUP BY code HAVING COUNT(*)>1)') === 0, 'aucun doublon de code');
  check(scalar("SELECT name FROM referral_partners WHERE id='rpart_lgc_DUPCODE1'") === 'Porteuse C', 'doublon : porteuse MIN(id) retenue');
  check(scalar("SELECT referral_discount_code_snapshot FROM stores WHERE id='vp_j'") === 'DUPCODE1', 'filleul de la porteuse duplicate non retenue conserve');
  check(scalar("SELECT COUNT(*) AS n FROM referral_partners WHERE whatsapp IS NOT NULL OR email IS NOT NULL OR note IS NOT NULL") === 0, 'aucune coordonnee copiee de la boutique (QO-08)');

  check(scalar("SELECT referral_discount_used FROM stores WHERE id='vp_g'") === 1, 'used=1 quand un credit existe deja');
  check(scalar("SELECT referral_discount_used FROM stores WHERE id='vp_h'") === 1, 'used=1 quand un paiement paid existe deja');
  check(scalar("SELECT referral_discount_used FROM stores WHERE id='vp_i'") === 1, 'used=1 quand un credit due existe deja');
  check(scalar("SELECT referral_discount_used FROM stores WHERE id='vp_k'") === 0, 'used=0 sans credit ni paiement paid');
  check(scalar("SELECT referral_discount_granted_at FROM stores WHERE id='vp_i'") === '2026-01-09T00:00:00Z', 'granted_at = created_at du filleul');
  check(scalar("SELECT referral_discount_eligible FROM stores WHERE id='vp_k'") === 1, 'porteuse elle-meme filleule traitee independamment');

  check(scalar("SELECT code_id FROM referral_credits WHERE id='cr_1'") === 'rcode_lgc_PARTNER1', 'credit rattache au code');
  check(scalar("SELECT amount FROM referral_credits WHERE id='cr_1'") === 500 && scalar("SELECT status FROM referral_credits WHERE id='cr_1'") === 'paid' && scalar("SELECT commission_rate_pct FROM referral_credits WHERE id='cr_1'") === 10, 'credit legacy : montant/statut inchanges, taux fige 10');
  check(scalar("SELECT code_id FROM referral_credits WHERE id='cr_4'") === null, 'credit sans porteuse non rattache');
  check(scalar('SELECT COUNT(*) AS n FROM referral_credits WHERE code_id IS NOT NULL AND code_id NOT IN (SELECT id FROM referral_codes)') === 0, 'aucun credit orphelin');

  const leaked = ['Porteuse A', '237600000001', 'LIC-A', '0000'].filter((value) => out1.includes(value));
  check(leaked.length === 0, 'rapport sans nom, telephone, licence ni PIN');

  // Suspension posterieure de vp_a : le statut du code ne doit pas changer (QO-04).
  d1("UPDATE stores SET is_active=0 WHERE id='vp_a'");
  const skipped = migrate();
  check(skipped.includes('skip 0005_partner_referral_codes (already applied)'), 'second run : migration deja appliquee, aucun backfill rejoue');
  const afterSkip = snapshot();
  check(afterSkip.rows === after1.rows && afterSkip.due === after1.due && afterSkip.paid === after1.paid && afterSkip.filleuls === after1.filleuls, 'second run (skip) : compteurs identiques');

  // Idempotence du backfill lui-meme : on retire le marqueur pour rejouer 0005.
  d1("DELETE FROM schema_migrations WHERE id='0005_partner_referral_codes'");
  const out2 = migrate();
  const report2 = reportOf(out2);
  const after2 = snapshot();
  console.info(`\nRapport 2 (backfill rejoue) : ${JSON.stringify(report2)}`);
  check(report2.codesCreated === 0 && report2.codesDisabledBySuspension === 0 && report2.filleulsReattached === 0 && report2.creditsReattached === 0, 'backfill rejoue : zero creation et zero rattachement');
  check(scalar("SELECT status FROM referral_codes WHERE code='PARTNER1'") === 'active', 'suspension posterieure ne modifie pas le statut (QO-04)');
  check(after2.rows === after1.rows && after2.due === after1.due && after2.paid === after1.paid && after2.filleuls === after1.filleuls, 'backfill rejoue : compteurs et credits identiques');

  // Contraintes cibles.
  function rejected(sql, label) {
    try {
      d1(sql);
      check(false, label);
    } catch {
      check(true, label);
    }
  }
  rejected("INSERT INTO referral_codes (id,code,partner_id,commission_rate_pct) VALUES ('zz_51','REFZZZZ51','rpart_lgc_PARTNER1',51)", 'taux 51 refuse');
  rejected("INSERT INTO referral_codes (id,code,partner_id,status) VALUES ('zz_st','REFZZZZST','rpart_lgc_PARTNER1','archived')", 'statut invalide refuse');
  rejected("INSERT INTO referral_codes (id,code,partner_id,origin) VALUES ('zz_or','REFZZZZOR','rpart_lgc_PARTNER1','unknown')", 'origine invalide refuse');
  rejected("INSERT INTO referral_codes (id,code,partner_id) VALUES ('zz_lo','reflower','rpart_lgc_PARTNER1')", 'code minuscule refuse');
  d1("INSERT INTO referral_codes (id,code,partner_id,commission_rate_pct) VALUES ('zz_0','REFZZZZ00','rpart_lgc_PARTNER1',0)");
  check(scalar("SELECT commission_rate_pct FROM referral_codes WHERE id='zz_0'") === 0, 'taux 0 accepte (QO-01)');
  d1("DELETE FROM referral_codes WHERE id='zz_0'");

  // Hard delete applicatif simule : les instantanes doivent survivre (QO-03).
  d1(`DELETE FROM referral_credits WHERE code_id='rcode_lgc_PARTNER1';
      UPDATE stores SET referred_by_code_id=NULL WHERE referred_by_code_id='rcode_lgc_PARTNER1';
      DELETE FROM referral_codes WHERE id='rcode_lgc_PARTNER1';
      DELETE FROM referral_partners WHERE id='rpart_lgc_PARTNER1' AND NOT EXISTS (SELECT 1 FROM referral_codes WHERE partner_id='rpart_lgc_PARTNER1');`);
  check(scalar("SELECT COUNT(*) AS n FROM stores WHERE id IN ('vp_g','vp_h','vp_i') AND referral_discount_eligible=1 AND referral_discount_code_snapshot='PARTNER1' AND referral_discount_partner_name_snapshot='Porteuse A'") === 3, 'instantanes survivent au hard delete du code (QO-03)');
  check(scalar("SELECT COUNT(*) AS n FROM stores WHERE id IN ('vp_g','vp_h','vp_i') AND referred_by_code_id IS NOT NULL") === 0, 'attribution passe a NULL apres hard delete');

  console.info(`\n${failures.length === 0 ? 'VERIFICATION REUSSIE' : `VERIFICATION EN ECHEC (${failures.length})`}`);
  if (failures.length) process.exitCode = 1;
} finally {
  rmSync(persistTo, { recursive: true, force: true });
}
