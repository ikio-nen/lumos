// The Tauri version names the built installer, so everything else derives from it.
import tauriConf from "../desktop/src-tauri/tauri.conf.json" with { type: "json" };

export interface Env {
  DB: D1Database;
  INSTALLERS?: R2Bucket;
  CONFIG: KVNamespace;
  ASSETS: Fetcher;
  APP_NAME: string;
  SIGNED_URL_TTL_SECONDS?: string;
  LRCLIB_BASE?: string;
  ADMIN_TOKEN?: string;
  ADMIN_SECRET?: string;
  TOKEN_SECRET?: string;
  DOWNLOAD_SIGNING_SECRET?: string;
  GITHUB_TOKEN?: string;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_REDIRECT_URI?: string;
}

export type TokenTier = "beta" | "supporter" | "team" | "dev";

export interface BuildConfig {
  name?: string;
  colors?: string[];
  glowSize?: number;
  lyricStyle?: "bubbles" | "big" | "karaoke" | "off";
  releaseKey?: string;
  notes?: string;
}

export interface AppConfig {
  latestVersion: string;
  installerKey: string;
  installerUrl: string;
  installerFilename: string;
  installerSha256: string;
  /** Contents of the installer's .sig file; the desktop updater refuses to run without a valid one. */
  installerSignature: string;
  installerSizeBytes: number | null;
  releaseNotes: string;
  maintenanceMode: boolean;
  updatedAt: number;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  latestVersion: tauriConf.version,
  installerKey: `releases/lumos-windows-${tauriConf.version}-setup.exe`,
  installerUrl: "",
  installerFilename: `Lumos-Windows-${tauriConf.version}-Setup.exe`,
  installerSha256: "",
  installerSignature: "",
  installerSizeBytes: null,
  releaseNotes:
    "Initial Tauri 2 Windows release: SMTC now-playing (Spotify/Chrome/VLC), WASAPI loopback glow pulse, LRCLIB word-by-word lyrics, transparent click-through overlay, local media drag/drop.",
  maintenanceMode: false,
  updatedAt: 0,
};

export interface TokenRow {
  id: string;
  user_id: string | null;
  label: string;
  tier: TokenTier;
  allowed_email: string | null;
  spotify_allowed: number;
  token_prefix: string;
  token_hash: string;
  build_config_json: string;
  max_downloads: number | null;
  download_count: number;
  expires_at: number | null;
  disabled: number;
  created_at: number;
  revoked_at: number | null;
  last_used_at: number | null;
}

export interface DownloadRow {
  id: string;
  token_id: string;
  token_label?: string;
  token_prefix?: string;
  version: string;
  r2_key: string;
  status: "signed" | "completed" | "denied";
  ip_hash: string | null;
  country: string | null;
  user_agent: string | null;
  bytes: number | null;
  created_at: number;
}

export interface SpotifyConnectionRow {
  session_id: string;
  token_id: string | null;
  linked_email: string | null;
  spotify_user_id: string | null;
  display_name: string | null;
  refresh_token_enc: string;
  access_token_enc: string | null;
  access_expires_at: number | null;
  scopes: string;
  sync_enabled: number;
  recently_played_enabled: number;
  library_enabled?: number;
  created_at: number;
  updated_at: number;
}
