export type DesktopOs = "windows" | "macos" | "linux";
export type VisitorOs = DesktopOs | "mobile" | "unknown";

/** Which download suits this visitor. Phones and tablets are told to come back on a computer. */
export function detectOs(ua: string, touchPoints = 0): VisitorOs {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return "mobile";
  // iPadOS claims to be a Mac, but no Mac has a touch screen.
  if (/Macintosh/i.test(ua)) return touchPoints > 1 ? "mobile" : "macos";
  if (/Windows NT/i.test(ua)) return "windows";
  if (/CrOS/i.test(ua)) return "unknown";
  if (/Linux|X11/i.test(ua)) return "linux";
  return "unknown";
}

export const visitorOs = (): VisitorOs => detectOs(navigator.userAgent, navigator.maxTouchPoints);

export const OS_NAMES: Record<DesktopOs, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
};

export const isDesktop = (os: VisitorOs): os is DesktopOs => Object.hasOwn(OS_NAMES, os);

/** Every published file. The first one listed for an OS is its default. */
export const DOWNLOADS: { name: string; os: DesktopOs; ext: string; fits: string; install?: string }[] = [
  { name: "Lumos-Windows-Setup.exe", os: "windows", ext: ".exe", fits: "Windows 10 or 11, 64-bit" },
  { name: "Lumos-macOS.dmg", os: "macos", ext: ".dmg", fits: "macOS 14.6 or newer, Apple Silicon and Intel" },
  { name: "Lumos-Linux.deb", os: "linux", ext: ".deb", fits: "Ubuntu, Debian, Mint, Pop!_OS" },
  {
    name: "Lumos-Linux.rpm",
    os: "linux",
    ext: ".rpm",
    fits: "Fedora",
    install: "sudo dnf install ./Lumos-Linux.rpm",
  },
  {
    name: "Lumos-Linux.AppImage",
    os: "linux",
    ext: ".AppImage",
    fits: "Any distro, nothing to install",
    install: "chmod +x Lumos-Linux.AppImage && ./Lumos-Linux.AppImage",
  },
  {
    name: "Lumos-Linux.tar.gz",
    os: "linux",
    ext: ".tar.gz",
    fits: "Arch and others, for your user only (needs WebKitGTK 4.1)",
    install: "tar -xzf Lumos-Linux.tar.gz -C ~/.local --strip-components=1",
  },
];

export const defaultDownload = (os: DesktopOs) => DOWNLOADS.find((d) => d.os === os)!;

export const RELEASES_URL = "https://github.com/ikio-nen/lumos/releases";
/** Works even when our own API is down. */
export const latestUrl = (name: string) => `${RELEASES_URL}/latest/download/${name}`;
