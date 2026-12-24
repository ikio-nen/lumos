import { useEffect, useState, type FormEvent } from "react";

type VerifyResponse = {
  ok: true;
  token: {
    label: string;
    tier: string;
    prefix: string;
    emailBound: boolean;
    linkedEmail: string | null;
    spotifyAllowed: boolean;
    downloadCount: number;
    maxDownloads: number | null;
    remainingDownloads: number | null;
    expiresAt: number | null;
  };
  buildConfig: {
    name?: string;
    colors?: string[];
    glowSize?: number;
    lyricStyle?: string;
    notes?: string;
  };
  release: {
    version: string;
    filename: string;
    sha256: string;
    sizeBytes: number | null;
    releaseNotes: string;
  };
  downloadUrl: string;
  expiresAt: number;
};

type PublicConfig = {
  latestVersion: string;
  installerFilename: string;
  installerSha256: string;
  installerSizeBytes: number | null;
  releaseNotes: string;
  maintenanceMode: boolean;
};

function fmtBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadPage({ onPalette }: { onPalette: (colors: string[]) => void }) {
  const [email, setEmail] = useState(() => new URLSearchParams(window.location.search).get("email") ?? "");
  const [token, setToken] = useState(() => new URLSearchParams(window.location.search).get("token") ?? "");
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState<VerifyResponse | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setCfg(d as PublicConfig);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!verified) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [verified]);

  async function verify(tokenValue: string, emailValue: string) {
    setError(null);
    setVerified(null);
    setLoading(true);
    try {
      const res = await fetch("/api/token/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: tokenValue.trim(), email: emailValue.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not verify token.");
        return;
      }
      const ok = data as VerifyResponse;
      setVerified(ok);
      if (ok.buildConfig.colors?.length) onPalette(ok.buildConfig.colors);
    } catch {
      setError("Could not reach the verification API. Make sure the Worker is running.");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token.trim()) return;
    void verify(token, email);
  }

  const secondsLeft = verified ? Math.max(0, Math.floor((verified.expiresAt - now) / 1000)) : 0;

  return (
    <div>
      <h1 className="section-title">download windows.</h1>
      <p className="section-sub">
        Enter the email address and access token issued to you. This unlocks a temporary signed R2
        installer link and (if enabled on your token) Spotify linking in <span className="mono">/listen</span>.
      </p>

      {cfg?.maintenanceMode && (
        <div className="notice err" style={{ marginBottom: 18 }}>
          Downloads are temporarily paused for maintenance.
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <form onSubmit={onSubmit}>
          <div className="grid-2">
            <div className="field">
              <label>Your Email</label>
              <input
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>
            <div className="field">
              <label>Access Token</label>
              <input
                className="input mono"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="lms_..."
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading || !token.trim()}>
            {loading ? "verifying..." : "verify & unlock"}
          </button>
        </form>
        {error && (
          <div className="notice err" style={{ marginTop: 14 }}>
            {error}
          </div>
        )}
      </div>

      {verified && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>{verified.buildConfig.name || verified.token.label}</h2>
            <span className="badge ok">{verified.token.tier}</span>
            {verified.token.spotifyAllowed && <span className="badge ok">spotify unlocked</span>}
            <span className="badge">v{verified.release.version}</span>
            <span className="spacer" />
            <span className="mono" style={{ color: secondsLeft > 0 ? "var(--ok)" : "var(--err)" }}>
              {secondsLeft > 0 ? `link valid ${secondsLeft}s` : "link expired"}
            </span>
          </div>

          <p style={{ marginBottom: 16 }}>{verified.release.releaseNotes}</p>

          {verified.buildConfig.colors?.length ? (
            <div className="row" style={{ marginBottom: 14 }}>
              <span className="mono" style={{ color: "var(--dim)" }}>
                build palette
              </span>
              <div className="swatches">
                {verified.buildConfig.colors.map((c) => (
                  <span key={c} className="swatch" style={{ background: c }} title={c} />
                ))}
              </div>
              {verified.buildConfig.lyricStyle && (
                <span className="badge">lyrics: {verified.buildConfig.lyricStyle}</span>
              )}
              {verified.buildConfig.glowSize && (
                <span className="badge">glow: {verified.buildConfig.glowSize}px</span>
              )}
            </div>
          ) : null}

          <div className="row" style={{ marginBottom: 16 }}>
            <a
              className="btn btn-primary"
              href={verified.downloadUrl}
              aria-disabled={secondsLeft <= 0}
              onClick={(e) => {
                if (secondsLeft <= 0) {
                  e.preventDefault();
                  void verify(token, email);
                }
              }}
            >
              {secondsLeft > 0 ? `download ${verified.release.filename}` : "refresh expired link"}
            </a>
            <span className="mono" style={{ color: "var(--muted)" }}>
              {fmtBytes(verified.release.sizeBytes)}
            </span>
            <span className="mono" style={{ color: "var(--dim)" }}>
              downloads: {verified.token.downloadCount}
              {verified.token.maxDownloads !== null ? ` / ${verified.token.maxDownloads}` : " (unlimited)"}
            </span>
          </div>

          {verified.release.sha256 && (
            <div className="notice mono" style={{ wordBreak: "break-all" }}>
              SHA-256: {verified.release.sha256}
            </div>
          )}
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h3>Current build</h3>
          <p className="mono" style={{ marginBottom: 6 }}>
            {cfg ? `v${cfg.latestVersion} · ${cfg.installerFilename}` : "v0.2.0 · NSIS installer"}
          </p>
          <p>
            Requires Windows 10/11 (x64) with Microsoft Edge WebView2 Runtime. Clean install and
            uninstall via Settings → Apps.
          </p>
        </div>
        <div className="card">
          <h3>SmartScreen note</h3>
          <p>
            Unsigned beta builds may trigger Windows SmartScreen (&ldquo;More info → Run
            anyway&rdquo;). Always compare the SHA-256 checksum above before installing.
          </p>
        </div>
      </div>
    </div>
  );
}
