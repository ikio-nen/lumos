export type LyricStyle = "bubbles" | "big" | "karaoke" | "off";
export type LyricPosition = "top" | "center" | "bottom";

export interface AppSettings {
  opacity: number;
  glowSize: number;
  glowPower: number;
  lyricStyle: LyricStyle;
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
  syncOffsetMs: number;
  monitorIndex: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  opacity: 0.95,
  glowSize: 20,
  glowPower: 1.0,
  lyricStyle: "karaoke",
  lyricSize: 1.0,
  lyricPosition: "center",
  palette: "from the art",
  alwaysOnTop: true,
  clickThrough: true,
  showChip: true,
  ambientIdle: true,
  gameModeLowGpu: false,
  reduceMotion: false,
  autostart: false,
  syncOffsetMs: 0,
  monitorIndex: 0,
};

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

export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  primary: boolean;
}
