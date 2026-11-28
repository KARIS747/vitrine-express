-- Programme de parrainage : codes attribués par l'admin + crédits commission

ALTER TABLE stores ADD COLUMN referral_code TEXT;
ALTER TABLE stores ADD COLUMN referred_by_store_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_stores_referral_code ON stores(referral_code);
CREATE INDEX IF NOT EXISTS idx_stores_referred_by ON stores(referred_by_store_id);

CREATE TABLE IF NOT EXISTS referral_credits (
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
);

CREATE INDEX IF NOT EXISTS idx_referral_credits_referrer ON referral_credits(referrer_store_id, status);
CREATE INDEX IF NOT EXISTS idx_referral_credits_referred ON referral_credits(referred_store_id);
