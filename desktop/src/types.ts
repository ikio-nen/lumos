export type LyricStyle =
  | "sing"
  | "thread"
  | "poster"
  | "monolith"
  | "constellation"
  | "stack"
  | "convo"
  | "off";
export type LyricPosition =
  | "top-left"
  | "top"
  | "top-right"
  | "left"
  | "center"
  | "right"
  | "bottom-left"
  | "bottom"
  | "bottom-right";
export type FontPack = "auto" | "calm" | "poster" | "mono" | "serif" | "round";

export interface AppSettings {
  settingsVersion: number;
  opacity: number;
  glowSize: number;
  glowPower: number;
  lyricStyle: LyricStyle;
  fontPack: FontPack;
  lyricSize: number;
  lyricPosition: LyricPosition;
  palette: string;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  showChip: boolean;
  ambientIdle: boolean;
  gameModeLowGpu: boolean;
  reduceMotion: boolean;
  autostart: boolean;
  keepAwake: boolean;
  resetSyncOnNextSong: boolean;
  matchCoverColors: boolean;
  lyricColorText: string;
  lyricColorHighlight: string;
  lyricColorSecondary: string;
  portalUrl: string;
  syncOffsetMs: number;
  monitorIndex: number;
  stageBgOpacity: number;
}

export const SETTINGS_VERSION = 2;

export const DEFAULT_SETTINGS: AppSettings = {
  settingsVersion: SETTINGS_VERSION,
  opacity: 0.72,
  glowSize: 10,
  glowPower: 0.75,
  lyricStyle: "sing",
  fontPack: "auto",
  lyricSize: 1.0,
  lyricPosition: "center",
  palette: "from the art",
  alwaysOnTop: true,
  clickThrough: true,
  showChip: false,
  ambientIdle: false,
  gameModeLowGpu: false,
  reduceMotion: false,
  autostart: false,
  keepAwake: true,
  resetSyncOnNextSong: true,
  matchCoverColors: true,
  lyricColorText: "#ffffff",
  lyricColorHighlight: "#e8b4ff",
  lyricColorSecondary: "#b9b4c4",
  portalUrl: "https://lumos.745482.xyz/listen",
  syncOffsetMs: 0,
  monitorIndex: 0,
  stageBgOpacity: 0.78,
};

const PRESET_ALIASES: Record<string, string> = {
  magenta: "velvet",
  ocean: "glacier",
  ember: "afterglow",
  lime: "emerald",
  white: "silver",
};

const STYLE_ALIASES: Record<string, LyricStyle> = {
  karaoke: "sing",
  big: "sing",
  bubbles: "thread",
};

/** Migrate v1 (or unversioned) saved settings once so the old thick frame never persists. */
export function migrateSettings(raw: Partial<AppSettings>): AppSettings {
  const merged: AppSettings = { ...DEFAULT_SETTINGS, ...raw };
  const ver = typeof raw.settingsVersion === "number" ? raw.settingsVersion : 1;
  if (raw.palette && PRESET_ALIASES[raw.palette]) {
    merged.palette = PRESET_ALIASES[raw.palette];
  }
  if (raw.lyricStyle && STYLE_ALIASES[raw.lyricStyle as string]) {
    merged.lyricStyle = STYLE_ALIASES[raw.lyricStyle as string];
  }
  if (ver < SETTINGS_VERSION) {
    merged.opacity = Math.min(merged.opacity, 0.72);
    merged.glowSize = Math.max(4, Math.min(18, Math.round(merged.glowSize / 2)));
    merged.glowPower = Math.min(merged.glowPower, 0.75);
    merged.settingsVersion = SETTINGS_VERSION;
  }
  return merged;
}

export interface NowPlayingPayload {
  sourceApp: string | null;
  title: string;
  artist: string;
  album: string;
  duration: number;
  position: number;
  playing: boolean;
  thumbnailDataUrl: string | null;
  updatedAtMs: number;
}

export interface SmtcStatus {
  readable: boolean;
  sessionCount: number;
  activePlayer: string | null;
  isPlaying: boolean;
  error: string | null;
}

export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  primary: boolean;
}
