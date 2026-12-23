export function DocsPage() {
  return (
    <div>
      <h1 className="section-title">docs.</h1>
      <p className="section-sub">
        Lumos Windows combines a Tauri 2 native overlay with a Cloudflare Workers / D1 / R2 / KV
        token-gated release portal.
      </p>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>Windows Hotkeys</h3>
          <p className="mono" style={{ lineHeight: 2 }}>
            Ctrl + Shift + B &nbsp; Show / hide overlay
            <br />
            Ctrl + Shift + L &nbsp; Toggle click-through
            <br />
            Esc &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Hide overlay
            <br />
            Tray icon &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Settings, monitor, autostart, exit
          </p>
        </div>
        <div className="card">
          <h3>Privacy Guarantees</h3>
          <p>
            WASAPI loopback computes RMS audio intensity in memory only — no audio is ever saved or
            uploaded. Local files (MP3, M4A, FLAC, WAV, OGG, MP4, .lrc) stay on disk. Spotify OAuth
            requests only currently-playing and recently-played with toggles defaulted off, and
            unlink deletes the encrypted D1 row immediately.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Cloudflare Setup (hold deploy until approved)</h3>
        <pre className="code">{`# 1. Authenticate Wrangler
npx wrangler login

# 2. Provision resources (only when Ikio approves)
npx wrangler d1 create lumos-db
npx wrangler r2 bucket create lumos-installers
npx wrangler kv namespace create CONFIG

# 3. Apply D1 schema
npx wrangler d1 migrations apply lumos-db --remote

# 4. Set secrets (never commit these)
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put TOKEN_SECRET
npx wrangler secret put DOWNLOAD_SIGNING_SECRET
npx wrangler secret put SPOTIFY_CLIENT_ID
npx wrangler secret put SPOTIFY_CLIENT_SECRET`}</pre>
      </div>

      <div className="card">
        <h3>Licence &amp; Attribution</h3>
        <p>
          MIT License. Derived from <span className="mono">VedSoni-dev/backlit</span> (reverse
          engineered from the MIT-licensed reference only; original licence notice preserved in{" "}
          <span className="mono">LICENSE</span>). Not affiliated with Verci, Lumn, or Spotify.
        </p>
      </div>
    </div>
  );
}
