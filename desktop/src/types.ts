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
export type LyricColorMode = "tint" | "white" | "gradient" | "cycle" | "prism";
export type GlowMode = "backlit" | "classic" | "aurora" | "pulse" | "spectrum" | "prism" | "cinema";
export type FontPack =
  | "auto"
  | "calm"
  | "poster"
  | "mono"
  | "serif"
  | "round"
  | "bebas"
  | "montserrat"
  | "poppins"
  | "grotesk"
  | "righteous"
  | "caveat"
  | "dela"
  | "marker"
  | "dmsans"
  | "sacramento"
  | "oswald";

export interface AudioBands {
  level: number;
  bass: number;
  mid: number;
  treble: number;
  beat: number;
}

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
  rotateGlow: boolean;
  lyricColorMode: LyricColorMode;
  customRim: boolean;
  rimPrimary: string;
  rimSecondary: string;
  rimAccent: string;
  glowMode: GlowMode;
  motionSpeed: number;
  glowSpread: number;
  beatReact: number;
  cornerGlow: boolean;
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
  rotateGlow: true,
  lyricColorMode: "tint",
  customRim: false,
  rimPrimary: "#b06cd9",
  rimSecondary: "#569ed6",
  rimAccent: "#f3eef8",
  glowMode: "backlit",
  motionSpeed: 1.0,
  glowSpread: 1.1,
  beatReact: 1.0,
  cornerGlow: true,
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

/** Choices older versions kept in the Controls window only, where the overlay could not see them. */
export function legacyPrefs(read: (key: string) => string | null): Partial<AppSettings> {
  const out: Partial<AppSettings> = {};
  const rotate = read("lumos:rotateGlow");
  if (rotate === "0" || rotate === "1") out.rotateGlow = rotate === "1";
  const mode = read("lumos:lyricColorMode");
  if (mode && ["tint", "white", "gradient", "cycle", "prism"].includes(mode)) {
    out.lyricColorMode = mode as LyricColorMode;
  }
  return out;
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
