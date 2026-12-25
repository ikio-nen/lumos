import { useEffect, useState } from "react";
import { navigate } from "../App";
import type { AuthUser } from "./LoginPage";
import {
  defaultDownload,
  DOWNLOADS,
  isDesktop,
  latestUrl,
  OS_NAMES,
  RELEASES_URL,
  visitorOs,
  type DesktopOs,
  type VisitorOs,
} from "../lib/platform";

type PublicConfig = {
  latestVersion: string;
  releaseNotes: string;
  maintenanceMode: boolean;
  /** Empty when nothing is published, null when the server could not check. */
  downloads: { name: string; size: number; sha256: string; url: string }[] | null;
};

const fmtBytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

function FirstLaunch({ os }: { os: DesktopOs }) {
  if (os === "windows") {
    return (
      <div className="card">
        <h3>First launch on Windows</h3>
        <p>
          SmartScreen may say it doesn&rsquo;t recognise the app. Click <strong>More info</strong>, then{" "}
          <strong>Run anyway</strong>. To remove Lumos, use Settings → Apps.
        </p>
      </div>
    );
  }
  if (os === "macos") {
    return (
      <div className="card">
        <h3>First launch on macOS</h3>
        <p>Lumos isn&rsquo;t notarized by Apple, so macOS blocks it once. To allow it:</p>
        <ol className="step-list">
          <li>Drag Lumos into Applications, open it, and close the warning.</li>
          <li>
            In System Settings → Privacy &amp; Security, scroll down and click <strong>Open Anyway</strong>.
          </li>
          <li>Allow system audio when asked. It only drives the glow, and lyrics work without it.</li>
        </ol>
        <p style={{ marginTop: 10 }}>macOS may ask for audio again after you update.</p>
      </div>
    );
  }
  return (
    <div className="card">
      <h3>Install on Linux</h3>
      <pre className="code">{`# Ubuntu, Debian, Mint
sudo apt install ./Lumos-Linux.deb

# Fedora
sudo dnf install ./Lumos-Linux.rpm

# AppImage
chmod +x Lumos-Linux.AppImage && ./Lumos-Linux.AppImage

# .tar.gz, for your user only (needs WebKitGTK 4.1)
tar -xzf Lumos-Linux.tar.gz -C ~/.local --strip-components=1`}</pre>
      <p style={{ marginTop: 10 }}>
        On Wayland, Lumos runs through XWayland, and hotkeys may only work while an X11 app is focused. The
        Controls window always works. GNOME needs the AppIndicator extension to show the tray icon.
      </p>
    </div>
  );
}

export function DownloadPage({ user }: { user: AuthUser | null }) {
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const picked = new URLSearchParams(window.location.search).get("os") as VisitorOs | null;
  const os = picked && isDesktop(picked) ? picked : visitorOs();
  const [helpOs, setHelpOs] = useState<DesktopOs>(isDesktop(os) ? os : "windows");

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setCfg(d as PublicConfig);
      })
      .catch(() => {}); // The links below work without it.
  }, []);

  const file = (name: string) => cfg?.downloads?.find((d) => d.name === name);
  const href = (name: string) => file(name)?.url ?? latestUrl(name);
  const main = isDesktop(os) ? defaultDownload(os) : null;
  const mainFile = main && file(main.name);
  const paused = cfg?.maintenanceMode ?? false;
  const unpublished = cfg?.downloads?.length === 0;
  const release = cfg?.downloads ? cfg : null; // otherwise the version and notes may be out of date

  return (
    <div>
      <h1 className="section-title">Download</h1>
      <p className="section-sub">Free and open source, for Windows, macOS and Linux. No invite token needed.</p>

      {!user ? (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3>Sign in to download</h3>
          <p style={{ marginTop: 6, marginBottom: 14 }}>
            Create a free account with your email and password to download the installer right away — no invite token required.
          </p>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate("/login?mode=signup&next=/download")}
            >
              Create free account
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => navigate("/login?next=/download")}
            >
              Sign in
            </button>
          </div>
        </div>
      ) : (
        <div className="row" style={{ marginBottom: 14 }}>
          <span className="badge ok">Signed in as {user.email}</span>
        </div>
      )}

      {(paused || unpublished) && (
        <div className="notice err" style={{ marginBottom: 18 }}>
          {paused ? (
            "Downloads are paused for maintenance. Please try again later."
          ) : (
            <>
              No download is available here right now. Check the{" "}
              <a href={RELEASES_URL} style={{ textDecoration: "underline" }}>
                releases page on GitHub
              </a>
              .
            </>
          )}
        </div>
      )}

      {user && !paused && !unpublished && (
        <>
          <div className="card" style={{ marginBottom: 18 }}>
            {main ? (
              <>
                <div className="row">
                  <a className="btn btn-primary" href={href(main.name)}>
                    Download for {OS_NAMES[main.os]}
                  </a>
                  <span className="mono dl-meta">
                    {[release && `v${release.latestVersion}`, main.ext, mainFile && fmtBytes(mainFile.size)]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </div>
                <p style={{ marginTop: 12 }}>
                  {main.os === "linux"
                    ? "This is the .deb, for Ubuntu and Debian based distros. Pick another format below if yours differs."
                    : `For ${main.fits}.`}
                </p>
              </>
            ) : os === "mobile" ? (
              <>
                <h3>Open this page on your computer</h3>
                <p>Lumos is a desktop app. Every file is listed below if you want to send one across.</p>
              </>
            ) : (
              <>
                <h3>Pick your system below</h3>
                <p>We couldn&rsquo;t tell which one you&rsquo;re on.</p>
              </>
            )}
            {release?.releaseNotes && <p style={{ marginTop: 12 }}>{release.releaseNotes}</p>}
          </div>

          <div className="card" style={{ marginBottom: 18 }}>
            <h3>All downloads</h3>
            <ul className="dl-list">
              {DOWNLOADS.map((d) => {
                const f = file(d.name);
                return (
                  <li key={d.name}>
                    <div className="dl-what">
                      <strong>
                        {OS_NAMES[d.os]} <span className="mono">{d.ext}</span>
                      </strong>
                      <span>{d.fits}</span>
                      {f && <span className="mono dl-sha">SHA-256 {f.sha256}</span>}
                    </div>
                    <span className="mono dl-meta">{f && fmtBytes(f.size)}</span>
                    <a className="btn btn-sm" href={href(d.name)} aria-label={`Download ${d.name}`}>
                      Download
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}

      <div className="row" role="group" aria-label="Installation help" style={{ marginBottom: 12 }}>
        {(Object.keys(OS_NAMES) as DesktopOs[]).map((o) => (
          <button
            key={o}
            type="button"
            className={`mood-chip${helpOs === o ? " active" : ""}`}
            aria-pressed={helpOs === o}
            onClick={() => setHelpOs(o)}
          >
            {OS_NAMES[o]}
          </button>
        ))}
      </div>
      <FirstLaunch os={helpOs} />
    </div>
  );
}
