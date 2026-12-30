export type LyricStyle =
  | "thread"
  | "sing"
  | "poster"
  | "flash"
  | "neon"
  | "vinyl"
  | "scroll"
  | "cutout"
  | "film"
  | "drop"
  | "monolith"
  | "constellation"
  | "stack"
  | "convo"
  | "off";
export type GlowPreset = "thin" | "medium" | "thick";
export type StageBackdropMode = "auto" | "dark" | "haze";
export type LyricAlign = "left" | "center";
export type CoverCardStyle = "rounded" | "square" | "circle" | "sleeve" | "frameless";
export type ArtPosition = "behind" | "right" | "left";
export const GLOW_PRESET_SIZES: Record<GlowPreset, number> = {
  thin: 10,
  medium: 18,
  thick: 30,
};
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
  bpm?: number;
  waveform?: number[];
}

export interface AppSettings {
  settingsVersion: number;
  opacity: number;
  edgeBarOpacity: number;
  glowSize: number;
  glowPower: number;
  lyricStyle: LyricStyle;
  fontPack: FontPack;
  lyricSize: number;
  lyricPosition: LyricPosition;
  lyricOffsetX: number;
  lyricOffsetY: number;
  palette: string;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  showExitButton: boolean;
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
  artBlur: number;
  artBrightness: number;
  artSaturation: number;
  artContrast: number;
  artVignette: number;
  showCoverCard: boolean;
  coverCardStyle: CoverCardStyle;
  artScale: number;
  artCardOpacity: number;
  artPosition: ArtPosition;
  artSpin: boolean;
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
  mixMode: boolean;
  glowPreset: GlowPreset;
  glowSingleColor: boolean;
  glowPrimaryWeight: number;
  stageBackdropMode: StageBackdropMode;
  lyricAlign: LyricAlign;
  hideControlsPlaying: boolean;
}

export const SETTINGS_VERSION = 2;

export const DEFAULT_SETTINGS: AppSettings = {
  settingsVersion: SETTINGS_VERSION,
  opacity: 0.72,
  edgeBarOpacity: 0.2,
  glowSize: 18,
  glowPower: 0.75,
  lyricStyle: "sing",
  fontPack: "auto",
  lyricSize: 1.0,
  lyricPosition: "center",
  lyricOffsetX: 0,
  lyricOffsetY: 0,
  palette: "from the art",
  alwaysOnTop: true,
  clickThrough: true,
  showExitButton: true,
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
  artBlur: 28,
  artBrightness: 0.55,
  artSaturation: 1.35,
  artContrast: 1.05,
  artVignette: 0.65,
  showCoverCard: false,
  coverCardStyle: "rounded",
  artScale: 1.0,
  artCardOpacity: 0.78,
  artPosition: "behind",
  artSpin: false,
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
  mixMode: false,
  glowPreset: "medium",
  glowSingleColor: false,
  glowPrimaryWeight: 60,
  stageBackdropMode: "auto",
  lyricAlign: "center",
  hideControlsPlaying: true,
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
  visual: "sing",
  "magnetic-rose": "sing",
  record: "vinyl",
  wall: "scroll",
  butter: "sing",
  codestyle: "sing",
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
  if (!["thin", "medium", "thick"].includes(merged.glowPreset)) {
    merged.glowPreset = DEFAULT_SETTINGS.glowPreset;
  }
  if (!["auto", "dark", "haze"].includes(merged.stageBackdropMode)) {
    merged.stageBackdropMode = DEFAULT_SETTINGS.stageBackdropMode;
  }
  if (!["left", "center"].includes(merged.lyricAlign)) {
    merged.lyricAlign = DEFAULT_SETTINGS.lyricAlign;
  }
  merged.artBlur = Math.max(0, Math.min(80, Number.isFinite(merged.artBlur) ? merged.artBlur : DEFAULT_SETTINGS.artBlur));
  merged.artBrightness = Math.max(
    0.1,
    Math.min(1.2, Number.isFinite(merged.artBrightness) ? merged.artBrightness : DEFAULT_SETTINGS.artBrightness),
  );
  merged.artSaturation = Math.max(
    0.5,
    Math.min(2.2, Number.isFinite(merged.artSaturation) ? merged.artSaturation : DEFAULT_SETTINGS.artSaturation),
  );
  merged.artContrast = Math.max(
    0.6,
    Math.min(1.6, Number.isFinite(merged.artContrast) ? merged.artContrast : DEFAULT_SETTINGS.artContrast),
  );
  merged.artVignette = Math.max(
    0,
    Math.min(1, Number.isFinite(merged.artVignette) ? merged.artVignette : DEFAULT_SETTINGS.artVignette),
  );
  merged.artScale = Math.max(
    0.5,
    Math.min(1.8, Number.isFinite(merged.artScale) ? merged.artScale : DEFAULT_SETTINGS.artScale),
  );
  merged.artCardOpacity = Math.max(
    0.15,
    Math.min(1, Number.isFinite(merged.artCardOpacity) ? merged.artCardOpacity : DEFAULT_SETTINGS.artCardOpacity),
  );
  if (!["rounded", "square", "circle", "sleeve", "frameless"].includes(merged.coverCardStyle)) {
    merged.coverCardStyle = DEFAULT_SETTINGS.coverCardStyle;
  }
  if (!["behind", "right", "left"].includes(merged.artPosition)) {
    merged.artPosition = DEFAULT_SETTINGS.artPosition;
  }
  merged.stageBgOpacity = Math.max(
    0,
    Math.min(1, Number.isFinite(merged.stageBgOpacity) ? merged.stageBgOpacity : DEFAULT_SETTINGS.stageBgOpacity),
  );
  merged.edgeBarOpacity = Math.max(
    0,
    Math.min(1, Number.isFinite(merged.edgeBarOpacity) ? merged.edgeBarOpacity : DEFAULT_SETTINGS.edgeBarOpacity),
  );
  merged.glowPrimaryWeight = Math.max(
    20,
    Math.min(
      80,
      Math.round(Number.isFinite(merged.glowPrimaryWeight) ? merged.glowPrimaryWeight : DEFAULT_SETTINGS.glowPrimaryWeight),
    ),
  );
  merged.lyricOffsetX = Math.max(
    -45,
    Math.min(45, Math.round(Number.isFinite(merged.lyricOffsetX) ? merged.lyricOffsetX : DEFAULT_SETTINGS.lyricOffsetX)),
  );
  merged.lyricOffsetY = Math.max(
    -45,
    Math.min(45, Math.round(Number.isFinite(merged.lyricOffsetY) ? merged.lyricOffsetY : DEFAULT_SETTINGS.lyricOffsetY)),
  );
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
