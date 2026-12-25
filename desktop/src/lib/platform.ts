// Which desktop OS this webview runs on, and the wording that depends on it.

export type Platform = "windows" | "macos" | "linux";

const ua = navigator.userAgent;
export const PLATFORM: Platform = /Mac OS X/.test(ua) ? "macos" : /Linux/.test(ua) ? "linux" : "windows";

export const OS_TEXT = {
  windows: {
    name: "Windows",
    fullScreenKey: "F11",
    source: "Windows media control",
    startup: "Start with Windows",
    players: "Open Spotify, Edge, Chrome, or VLC and start playing.",
  },
  macos: {
    name: "macOS",
    fullScreenKey: "Cmd+Enter",
    source: "macOS Now Playing",
    startup: "Open at login",
    players: "Open Spotify, Apple Music, Safari, or Chrome and start playing.",
  },
  linux: {
    name: "Linux",
    fullScreenKey: "F11",
    source: "Your desktop's media control",
    startup: "Start at login",
    players: "Open Spotify, Firefox, Chromium, or VLC and start playing.",
  },
}[PLATFORM];
