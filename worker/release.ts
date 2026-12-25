// Public downloads live on GitHub Releases. Each release carries latest.json, written by
// scripts/release-manifest.mjs, with every file's size and checksum.
const REPO = "https://github.com/ikio-nen/lumos";
const LATEST_MANIFEST = `${REPO}/releases/latest/download/latest.json`;
const FRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;

export const WINDOWS_INSTALLER = "Lumos-Windows-Setup.exe";
export const RELEASE_FILES = [
  WINDOWS_INSTALLER,
  "Lumos-macOS.dmg",
  "Lumos-Linux.deb",
  "Lumos-Linux.rpm",
  "Lumos-Linux.AppImage",
  "Lumos-Linux.tar.gz",
];

export interface ReleaseFile {
  name: string;
  size: number;
  sha256: string;
  url: string;
}

export interface Release {
  version: string;
  notes: string;
  files: ReleaseFile[];
}

/** Validate latest.json and pin each link to that version, so links and checksums always match. */
export function parseRelease(raw: unknown): Release | null {
  const src = raw as Partial<Release> | null;
  if (!src || typeof src.version !== "string" || !/^\d+\.\d+\.\d+$/.test(src.version)) return null;
  if (!Array.isArray(src.files)) return null;
  const files = src.files
    .filter(
      (f) =>
        RELEASE_FILES.includes(f?.name) &&
        Number.isSafeInteger(f.size) &&
        /^[0-9a-f]{64}$/.test(f.sha256),
    )
    .map(({ name, size, sha256 }) => ({
      name,
      size,
      sha256,
      url: `${REPO}/releases/download/v${src.version}/${name}`,
    }));
  if (!files.length) return null;
  return { version: src.version, notes: typeof src.notes === "string" ? src.notes : "", files };
}

// ponytail: cached per Worker isolate; move to KV if GitHub ever rate-limits these reads.
let cached: { release: Release | null | undefined; until: number } = { release: undefined, until: 0 };

/** Open a published file. Null when GitHub refuses, fails, or takes too long to start answering. */
export async function openReleaseFile(url: string): Promise<ReadableStream | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { "user-agent": "lumos-worker" }, signal: abort.signal });
    return res.ok ? res.body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer); // only the wait is limited, not the download itself
  }
}

/** The latest published release, null when GitHub says there is none, or undefined when we can't tell. */
export async function latestRelease(now = Date.now()): Promise<Release | null | undefined> {
  if (now < cached.until) return cached.release;
  try {
    const res = await fetch(LATEST_MANIFEST, {
      headers: { "user-agent": "lumos-worker" },
      signal: AbortSignal.timeout(4000),
    });
    const release = res.ok ? parseRelease(await res.json()) : null;
    if (release) {
      cached = { release, until: now + FRESH_MS };
      return release;
    }
    if (res.status === 404) cached.release ??= null;
  } catch {
    // Keep the last good answer below.
  }
  cached = { release: cached.release, until: now + RETRY_MS };
  return cached.release;
}
