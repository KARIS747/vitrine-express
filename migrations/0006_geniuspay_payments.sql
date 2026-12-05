-- Migration 0006 : Transactions de paiement en ligne (GeniusPay)
CREATE TABLE IF NOT EXISTS payment_transactions (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    plan TEXT NOT NULL,                      -- 'pro' | 'premium'
    months INTEGER NOT NULL DEFAULT 12,
    amount INTEGER NOT NULL,                 -- Montant en XAF/FCFA
    currency TEXT NOT NULL DEFAULT 'XAF',
    provider TEXT NOT NULL DEFAULT 'geniuspay',
    provider_reference TEXT UNIQUE,          -- Ex: MTX-A1B2C3D4E5
    provider_payment_id TEXT,                -- ID numérique retourné par GeniusPay
    checkout_url TEXT,
    status TEXT NOT NULL DEFAULT 'pending',  -- 'pending' | 'paid' | 'failed' | 'cancelled' | 'expired'
    promo_applied INTEGER NOT NULL DEFAULT 0,
    metadata TEXT,                           -- JSON brut ou métadonnées
    paid_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_store ON payment_transactions(store_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_status ON payment_transactions(status);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_provider_ref ON payment_transactions(provider_reference);
