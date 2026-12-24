-- Optional Spotify library toggle (liked songs, saved albums, playlists).
-- Defaults to OFF (0) until the user explicitly enables it.
ALTER TABLE spotify_connections ADD COLUMN library_enabled INTEGER NOT NULL DEFAULT 0;
