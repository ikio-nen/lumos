-- Lumos Windows D1 Schema
-- Users, SHA-256 hashed email-bound access tokens (with tiers & per-user build config),
-- download audit logs, and AES-256-GCM encrypted Spotify OAuth connections.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'beta' CHECK (tier IN ('beta', 'supporter', 'team', 'dev')),
  allowed_email TEXT,
  spotify_allowed INTEGER NOT NULL DEFAULT 1,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  build_config_json TEXT NOT NULL DEFAULT '{}',
  max_downloads INTEGER,
  download_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  last_used_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_tokens_hash ON tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_tokens_user ON tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_tokens_email ON tokens(allowed_email);
CREATE INDEX IF NOT EXISTS idx_tokens_disabled ON tokens(disabled);

CREATE TABLE IF NOT EXISTS downloads (
  id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('signed', 'completed', 'denied')),
  ip_hash TEXT,
  country TEXT,
  user_agent TEXT,
  bytes INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_downloads_token ON downloads(token_id);
CREATE INDEX IF NOT EXISTS idx_downloads_created ON downloads(created_at DESC);

-- Spotify OAuth connections (Authorization Code flow).
-- Requires an active email-bound token (token_id). Refresh token is encrypted
-- at rest with AES-256-GCM using TOKEN_SECRET. Both toggles default OFF (0).
CREATE TABLE IF NOT EXISTS spotify_connections (
  session_id TEXT PRIMARY KEY,
  token_id TEXT REFERENCES tokens(id) ON DELETE CASCADE,
  linked_email TEXT,
  spotify_user_id TEXT,
  display_name TEXT,
  refresh_token_enc TEXT NOT NULL,
  access_token_enc TEXT,
  access_expires_at INTEGER,
  scopes TEXT NOT NULL,
  sync_enabled INTEGER NOT NULL DEFAULT 0,
  recently_played_enabled INTEGER NOT NULL DEFAULT 0,
  library_enabled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS spotify_oauth_states (
  state TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  linked_email TEXT,
  return_to TEXT NOT NULL DEFAULT '/listen',
  expires_at INTEGER NOT NULL
);
