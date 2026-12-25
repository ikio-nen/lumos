import { useCallback, useEffect, useState, type FormEvent } from "react";

type AdminToken = {
  id: string;
  label: string;
  tier: "beta" | "supporter" | "team" | "dev";
  allowedEmail: string | null;
  spotifyAllowed: boolean;
  prefix: string;
  buildConfig: {
    name?: string;
    colors?: string[];
    glowSize?: number;
    lyricStyle?: string;
  };
  maxDownloads: number | null;
  downloadCount: number;
  expiresAt: number | null;
  disabled: boolean;
  status: "active" | "disabled" | "expired" | "exhausted";
  createdAt: number;
  lastUsedAt: number | null;
};

type DownloadLog = {
  id: string;
  token_label?: string;
  token_prefix?: string;
  version: string;
  r2_key: string;
  status: string;
  country: string | null;
  bytes: number | null;
  created_at: number;
};

type AppConfig = {
  latestVersion: string;
  installerKey: string;
  installerUrl: string;
  installerFilename: string;
  installerSha256: string;
  installerSignature: string;
  installerSizeBytes: number | null;
  releaseNotes: string;
  maintenanceMode: boolean;
};

const SESSION_KEY = "lumos:admin-token";

export function AdminPage() {
  const [adminSecret, setAdminSecret] = useState(() => sessionStorage.getItem(SESSION_KEY) ?? "");
  const [authed, setAuthed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tokens, setTokens] = useState<AdminToken[]>([]);
  const [downloads, setDownloads] = useState<DownloadLog[]>([]);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ raw: string; email: string } | null>(null);

  // Create form
  const [label, setLabel] = useState("");
  const [allowedEmail, setAllowedEmail] = useState("");
  const [spotifyAllowed, setSpotifyAllowed] = useState(true);
  const [tier, setTier] = useState<AdminToken["tier"]>("beta");
  const [buildName, setBuildName] = useState("");
  const [colorsText, setColorsText] = useState("#ff2fb3, #8f3dff, #ff6a3d");
  const [lyricStyle, setLyricStyle] = useState("karaoke");
  const [maxDownloads, setMaxDownloads] = useState("5");
  const [expiresDays, setExpiresDays] = useState("30");

  const headers = useCallback(
    () => ({
      authorization: `Bearer ${adminSecret.trim()}`,
      "content-type": "application/json",
    }),
    [adminSecret],
  );

  const loadAll = useCallback(async () => {
    setError(null);
    const [tRes, dRes, cRes] = await Promise.all([
      fetch("/api/admin/tokens", { headers: headers() }),
      fetch("/api/admin/downloads", { headers: headers() }),
      fetch("/api/admin/config", { headers: headers() }),
    ]);
    if (tRes.status === 401) {
      setAuthed(false);
      setError("Unauthorized. Check your ADMIN_TOKEN.");
      return;
    }
    const [tData, dData, cData] = await Promise.all([tRes.json(), dRes.json(), cRes.json()]);
    if (tData.ok) setTokens(tData.tokens);
    if (dData.ok) setDownloads(dData.downloads);
    if (cData.ok) setConfig(cData.config);
    setAuthed(true);
    sessionStorage.setItem(SESSION_KEY, adminSecret.trim());
  }, [adminSecret, headers]);

  useEffect(() => {
    if (adminSecret) void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    await loadAll();
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreatedInvite(null);
    const colors = colorsText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^#[0-9a-fA-F]{6}$/.test(s));

    const boundEmail = allowedEmail.trim().toLowerCase();
    const res = await fetch("/api/admin/tokens", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        label,
        tier,
        allowedEmail: boundEmail || undefined,
        spotifyAllowed,
        maxDownloads: maxDownloads ? Number(maxDownloads) : null,
        expiresInDays: expiresDays ? Number(expiresDays) : null,
        buildConfig: {
          name: buildName || label,
          colors,
          lyricStyle,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(data.error || "Could not create token.");
      return;
    }
    setCreatedInvite({ raw: data.rawToken, email: boundEmail });
    setLabel("");
    setAllowedEmail("");
    setBuildName("");
    setNotice("Email-bound token created. Copy it now — only its SHA-256 hash is stored.");
    await loadAll();
  }

  async function toggleDisable(tok: AdminToken) {
    await fetch(`/api/admin/tokens/${tok.id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ disabled: !tok.disabled }),
    });
    await loadAll();
  }

  async function removeToken(tok: AdminToken) {
    await fetch(`/api/admin/tokens/${tok.id}`, {
      method: "DELETE",
      headers: headers(),
    });
    await loadAll();
  }

  async function saveConfig(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    const res = await fetch("/api/admin/config", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (data.ok) {
      setConfig(data.config);
      setNotice("KV release config updated.");
    } else {
      setError(data.error || "Could not update config.");
    }
  }

  if (!authed) {
    return (
      <div style={{ maxWidth: 460 }}>
        <h1 className="section-title">admin.</h1>
        <p className="section-sub">
          Authenticate with <span className="mono">ADMIN_TOKEN</span> (stored in this tab&apos;s
          sessionStorage only).
        </p>
        <form className="card" onSubmit={onLogin}>
          <div className="field">
            <label>Admin Token</label>
            <input
              type="password"
              className="input"
              value={adminSecret}
              onChange={(e) => setAdminSecret(e.target.value)}
              placeholder="ADMIN_TOKEN"
            />
          </div>
          {error && (
            <div className="notice err" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={!adminSecret.trim()}>
            sign in
          </button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: 20 }}>
        <h1 className="section-title" style={{ margin: 0 }}>
          admin.
        </h1>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => void loadAll()}>
          refresh
        </button>
        <button
          className="btn btn-sm btn-danger"
          onClick={() => {
            sessionStorage.removeItem(SESSION_KEY);
            setAuthed(false);
            setAdminSecret("");
          }}
        >
          lock
        </button>
      </div>

      {error && (
        <div className="notice err" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="notice ok" style={{ marginBottom: 14 }}>
          {notice}
        </div>
      )}
      {createdInvite && (
        <div className="card" style={{ marginBottom: 18, borderColor: "rgba(91, 224, 149, 0.4)" }}>
          <div className="mono" style={{ color: "var(--ok)", marginBottom: 6 }}>
            NEW TOKEN{createdInvite.email ? ` FOR ${createdInvite.email}` : ""} (shown once — copy now)
          </div>
          <div className="row">
            <code className="mono" style={{ fontSize: 14, wordBreak: "break-all" }}>
              {createdInvite.raw}
            </code>
            <button
              className="btn btn-sm"
              onClick={() => void navigator.clipboard.writeText(createdInvite.raw)}
            >
              copy token
            </button>
            <button
              className="btn btn-sm"
              onClick={() =>
                void navigator.clipboard.writeText(
                  `Here is your Lumos access token${createdInvite.email ? ` (bound to ${createdInvite.email})` : ""}:\n\nToken: ${createdInvite.raw}\n\nOpen ${window.location.origin}/listen and enter your email + token to link Spotify.`,
                )
              }
            >
              copy email invite
            </button>
          </div>
        </div>
      )}

      <div className="grid-2" style={{ marginBottom: 18 }}>
        <form className="card" onSubmit={onCreate}>
          <h3 style={{ marginBottom: 12 }}>Create email-bound token</h3>
          <div className="field">
            <label>Label / Holder</label>
            <input
              className="input"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Friend beta"
            />
          </div>
          <div className="field">
            <label>Allowed Email (locks the Spotify link)</label>
            <input
              type="email"
              required
              className="input"
              value={allowedEmail}
              onChange={(e) => setAllowedEmail(e.target.value)}
              placeholder="friend@example.com"
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Tier</label>
              <select
                className="select"
                value={tier}
                onChange={(e) => setTier(e.target.value as AdminToken["tier"])}
              >
                <option value="beta">beta</option>
                <option value="supporter">supporter</option>
                <option value="team">team</option>
                <option value="dev">dev</option>
              </select>
            </div>
            <div className="field">
              <label>Lyric style</label>
              <select
                className="select"
                value={lyricStyle}
                onChange={(e) => setLyricStyle(e.target.value)}
              >
                <option value="karaoke">karaoke</option>
                <option value="big">big</option>
                <option value="bubbles">bubbles</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label>Per-user build name</label>
            <input
              className="input"
              value={buildName}
              onChange={(e) => setBuildName(e.target.value)}
              placeholder="Optional display name"
            />
          </div>
          <div className="field">
            <label>Palette hex colours</label>
            <input
              className="input mono"
              value={colorsText}
              onChange={(e) => setColorsText(e.target.value)}
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Max downloads</label>
              <input
                type="number"
                min="1"
                className="input"
                value={maxDownloads}
                onChange={(e) => setMaxDownloads(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Expires in (days)</label>
              <input
                type="number"
                min="1"
                className="input"
                value={expiresDays}
                onChange={(e) => setExpiresDays(e.target.value)}
              />
            </div>
          </div>
          <label className="row" style={{ marginBottom: 14, fontSize: 13.5, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={spotifyAllowed}
              onChange={(e) => setSpotifyAllowed(e.target.checked)}
            />
            Allow Spotify linking for this token
          </label>
          <button type="submit" className="btn btn-primary">
            create token
          </button>
        </form>

        {config && (
          <form className="card" onSubmit={saveConfig}>
            <h3 style={{ marginBottom: 12 }}>KV Release Config</h3>
            <p style={{ marginBottom: 12 }}>
              Version, filename and checksum come from the latest GitHub release once one is published. These
              values are the fallback.
            </p>
            <div className="field">
              <label>Latest version</label>
              <input
                className="input mono"
                value={config.latestVersion}
                onChange={(e) => setConfig({ ...config, latestVersion: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Installer URL (no-R2 fallback, HTTPS)</label>
              <input
                className="input mono"
                placeholder="https://github.com/owner/repo/releases/download/..."
                value={config.installerUrl || ""}
                onChange={(e) => setConfig({ ...config, installerUrl: e.target.value })}
              />
            </div>
            <div className="field">
              <label>R2 object key (optional)</label>
              <input
                className="input mono"
                value={config.installerKey}
                onChange={(e) => setConfig({ ...config, installerKey: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Download filename</label>
              <input
                className="input mono"
                value={config.installerFilename}
                onChange={(e) => setConfig({ ...config, installerFilename: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Installer SHA-256</label>
              <input
                className="input mono"
                value={config.installerSha256}
                onChange={(e) => setConfig({ ...config, installerSha256: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Update signature (.sig contents, for older apps that update with a token)</label>
              <input
                className="input mono"
                value={config.installerSignature}
                onChange={(e) => setConfig({ ...config, installerSignature: e.target.value })}
              />
            </div>
            <label className="row" style={{ marginBottom: 14, fontSize: 13.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.maintenanceMode}
                onChange={(e) => setConfig({ ...config, maintenanceMode: e.target.checked })}
              />
              Maintenance mode (pause downloads)
            </label>
            <button type="submit" className="btn">
              save config
            </button>
          </form>
        )}
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h3 style={{ marginBottom: 10 }}>Tokens ({tokens.length})</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Label</th>
                <th>Email</th>
                <th>Tier</th>
                <th>Spotify</th>
                <th>Status</th>
                <th>Downloads</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tokens.map((t) => (
                <tr key={t.id}>
                  <td>
                    {t.label}
                    <div className="mono" style={{ color: "var(--dim)", fontSize: 11 }}>
                      {t.prefix}…
                    </div>
                  </td>
                  <td className="mono">{t.allowedEmail || "any"}</td>
                  <td>
                    <span className="badge">{t.tier}</span>
                  </td>
                  <td>
                    <span className={`badge ${t.spotifyAllowed ? "ok" : "err"}`}>
                      {t.spotifyAllowed ? "allowed" : "blocked"}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        t.status === "active" ? "ok" : t.status === "expired" ? "warn" : "err"
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="mono">
                    {t.downloadCount}
                    {t.maxDownloads !== null ? ` / ${t.maxDownloads}` : ""}
                  </td>
                  <td>
                    <div className="row">
                      <button className="btn btn-sm" onClick={() => void toggleDisable(t)}>
                        {t.disabled ? "enable" : "revoke"}
                      </button>
                      <button className="btn btn-sm btn-danger" onClick={() => void removeToken(t)}>
                        delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {tokens.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ color: "var(--dim)" }}>
                    No tokens yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 10 }}>Recent downloads ({downloads.length})</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Token</th>
                <th>Status</th>
                <th>Version</th>
                <th>Country</th>
              </tr>
            </thead>
            <tbody>
              {downloads.map((d) => (
                <tr key={d.id}>
                  <td className="mono">{new Date(d.created_at).toLocaleString()}</td>
                  <td>{d.token_label || d.token_prefix || "—"}</td>
                  <td>
                    <span
                      className={`badge ${
                        d.status === "completed" ? "ok" : d.status === "signed" ? "warn" : "err"
                      }`}
                    >
                      {d.status}
                    </span>
                  </td>
                  <td className="mono">{d.version}</td>
                  <td className="mono">{d.country || "—"}</td>
                </tr>
              ))}
              {downloads.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ color: "var(--dim)" }}>
                    No download events yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
