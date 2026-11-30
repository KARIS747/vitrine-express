-- =========================================================================
-- 0005_partner_referral_codes.sql — Codes de parrainage autonomes (ADR-0005)
-- =========================================================================
-- Cible : referral_partners + referral_codes independants des boutiques,
-- attribution via stores.referred_by_code_id, instantanes de reduction sur
-- stores, credits rattaches a un code et a un partenaire.
--
-- Ce fichier ne contient QUE des DDL idempotents (CREATE ... IF NOT EXISTS).
-- Les operations non-idempotentes sont pilotees par scripts/migrate-d1.mjs :
--   1. reconstruction de referral_credits (ALTER TABLE ... RENAME / copy / DROP)
--      si code_id n'existe pas encore ;
--   2. verification pragma_table_info('stores') avant chaque ALTER TABLE ADD COLUMN ;
--   3. backfill JSON pilote (normalisation, doublons, anomalies, rattachements) ;
--   4. rapport sans donnee personnelle + markApplied.
-- L'ordre d'execution dans le runner est : rebuild credits -> ALTER stores ->
-- ce fichier SQL -> backfill. Les indexes dependant des nouvelles colonnes ne
-- peuvent donc etre crees qu'apres ces deux etapes.
--
-- QO-01 : commission_rate_pct INTEGER 0..50, defaut 10.
-- QO-03 : les instantanes sur stores survivent au DELETE du code.
-- QO-04 : statut legacy fixe au backfill, jamais recalcule ensuite.
-- QO-07 : les colonnes legacy restent en place, read-only/deprecated.
-- QO-08 : aucune coordonnee de boutique copiee dans le partenaire.
-- =========================================================================

-- 1. Identite du promoteur externe. whatsapp/email/note sont admin-only et
--    restent NULL pour les partenaires 'legacy' (QO-08, QO-10).
CREATE TABLE IF NOT EXISTS referral_partners (
    id TEXT PRIMARY KEY,                 -- rpart_<uuid8> ; rpart_lgc_<code> au backfill
    name TEXT NOT NULL,                  -- 1..80 apres trim
    whatsapp TEXT,
    email TEXT,
    note TEXT,                           -- non journalise
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Le code est la ressource autonome. Le nom generique 'partners' est ecarte
--    (ADR §7). UNIQUE sur code + indexes de filtrage.
CREATE TABLE IF NOT EXISTS referral_codes (
    id TEXT PRIMARY KEY,                 -- rcode_<uuid8> ; rcode_lgc_<code> au backfill
    code TEXT NOT NULL UNIQUE,           -- deja normalise : [A-Z0-9]{4,16}
    partner_id TEXT NOT NULL REFERENCES referral_partners(id) ON DELETE RESTRICT,
    commission_rate_pct INTEGER NOT NULL DEFAULT 10 CHECK (commission_rate_pct BETWEEN 0 AND 50),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    origin TEXT NOT NULL DEFAULT 'external' CHECK (origin IN ('external', 'legacy')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (length(code) BETWEEN 4 AND 16),
    CHECK (code NOT GLOB '*[^A-Z0-9]*')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_codes_code ON referral_codes(code);
CREATE INDEX IF NOT EXISTS idx_referral_codes_partner ON referral_codes(partner_id);
CREATE INDEX IF NOT EXISTS idx_referral_codes_status ON referral_codes(status);

-- 3. referral_credits est reconstruit par le runner (voir en-tete). La table
--    cible est decrite dans schema.sql ; les indexes ci-dessous ne sont crees
--    qu'apres la reconstruction et l'ajout des colonnes stores.
CREATE INDEX IF NOT EXISTS idx_referral_credits_code_status ON referral_credits(code_id, status);
CREATE INDEX IF NOT EXISTS idx_referral_credits_partner ON referral_credits(partner_id);
CREATE INDEX IF NOT EXISTS idx_referral_credits_referred ON referral_credits(referred_store_id);
-- Index legacy conserve jusqu'a 0006 (QO-07).
CREATE INDEX IF NOT EXISTS idx_referral_credits_referrer ON referral_credits(referrer_store_id, status);

-- 4. Attribution et instantanes de reduction (QO-03).
CREATE INDEX IF NOT EXISTS idx_stores_referred_by_code ON stores(referred_by_code_id);
