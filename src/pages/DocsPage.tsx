const KEYS = [
  ["Show or hide the overlay", "Ctrl+Shift+B"],
  ["Click through on or off", "Ctrl+Shift+L"],
  ["Quit", "Ctrl+Shift+Q"],
  ["Full-screen lyrics, in the Lumos window", "F11 or Cmd+Enter"],
  ["List every full-screen shortcut", "?"],
];

export function DocsPage() {
  return (
    <div>
      <h1 className="section-title">Docs</h1>
      <p className="section-sub">
        Lumos is a Tauri 2 desktop overlay for Windows, macOS and Linux, plus a web player and
        downloads served by a Cloudflare Worker.
      </p>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>Shortcuts</h3>
          <dl className="key-list">
            {KEYS.map(([action, key]) => (
              <div key={action}>
                <dt>{action}</dt>
                <dd className="mono">{key}</dd>
              </div>
            ))}
          </dl>
          <p style={{ marginTop: 10 }}>The tray icon has these too, plus settings and display choice.</p>
        </div>
        <div className="card">
          <h3>Privacy</h3>
          <p>
            Lumos measures the loudness of your system audio in memory. No audio is ever saved or
            uploaded. Local files (MP3, M4A, FLAC, WAV, OGG, MP4, .lrc) stay on disk. Connecting
            Spotify asks for your current and recently played songs only. Both start switched off, and
            disconnecting deletes the stored tokens at once.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>What each system uses, and its limits</h3>
        <p>
          <strong>Windows 10 / 11:</strong> media controls through SMTC, audio through WASAPI loopback.
        </p>
        <p style={{ marginTop: 10 }}>
          <strong>macOS 14.6+:</strong> now playing comes from the bundled open-source{" "}
          <a href="https://github.com/ungive/mediaremote-adapter" style={{ textDecoration: "underline" }}>
            mediaremote-adapter
          </a>
          . Apple offers no official way to read it, so a future macOS update could break it. The glow pulse
          needs the system audio permission, which macOS may ask for again after an update.
        </p>
        <p style={{ marginTop: 10 }}>
          <strong>Linux x64:</strong> any MPRIS player, with audio through PulseAudio or PipeWire. Needs
          WebKitGTK 4.1. On Wayland it runs through XWayland, where hotkeys may only work while an X11 app is
          focused. GNOME needs the AppIndicator extension to show the tray icon.
        </p>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Cloudflare setup (hold deploy until approved)</h3>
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
        <h3>Licence and attribution</h3>
        <p>
          MIT License. Derived from <span className="mono">VedSoni-dev/backlit</span> (reverse
          engineered from the MIT-licensed reference only; original licence notice preserved in{" "}
          <span className="mono">LICENSE</span>). Not affiliated with Verci, Lumn, or Spotify.
        </p>
      </div>
    </div>
  );
}
