-- Journal des erreurs client et serveur remontées par l'application.
CREATE TABLE IF NOT EXISTS error_events (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL DEFAULT 'client', -- 'client' | 'server'
    message TEXT NOT NULL,
    stack TEXT,
    url TEXT,
    user_agent TEXT,
    store_id TEXT,
    release TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_error_events_created ON error_events(created_at);
CREATE INDEX IF NOT EXISTS idx_error_events_source ON error_events(source);
