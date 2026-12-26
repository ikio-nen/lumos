import { useEffect, useState } from "react";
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
  maintenanceMode: boolean;
  /** Empty when nothing is published, null when the server could not check. */
  downloads: { name: string; size: number; sha256: string; url: string }[] | null;
};

const fmtBytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

function FirstLaunch({ os }: { os: DesktopOs }) {
  if (os === "windows") {
    return (
      <div className="card">
        <h3>Open it on Windows</h3>
        <ol className="step-list">
          <li>Open the file you downloaded.</li>
          <li>
            If SmartScreen appears, click <strong>More info</strong>, then <strong>Run anyway</strong>.
          </li>
        </ol>
      </div>
    );
  }
  if (os === "macos") {
    return (
      <div className="card">
        <h3>Open it on macOS</h3>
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
      <h3>Install it on Linux</h3>
      <p>Open the .deb file, or run this in the folder you saved it to:</p>
      <pre className="code">sudo apt install ./Lumos-Linux.deb</pre>
      <p style={{ marginTop: 10 }}>
        Not on Ubuntu, Debian or Mint? Pick another format below. On Wayland, Lumos runs through XWayland, and hotkeys
        may only work while an X11 app is focused. GNOME needs the AppIndicator extension to show the tray icon.
      </p>
    </div>
  );
}

export function DownloadPage() {
  // undefined while loading, null when our API is down. The links work without it.
  const [cfg, setCfg] = useState<PublicConfig | null>();
  const [started, setStarted] = useState(false);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [os, setOs] = useState<VisitorOs>(() => {
    const picked = new URLSearchParams(window.location.search).get("os") as VisitorOs | null;
    return picked && isDesktop(picked) ? picked : visitorOs();
  });

  useEffect(() => {
    fetch("/api/config", { signal: AbortSignal.timeout(6000) })
      .then((r) => r.json())
      .then((d) => setCfg(d.ok ? (d as PublicConfig) : null))
      .catch(() => setCfg(null));
  }, []);

  const file = (name: string) => cfg?.downloads?.find((d) => d.name === name);
  const href = (name: string) => file(name)?.url ?? latestUrl(name);
  const main = isDesktop(os) ? defaultDownload(os) : null;
  const mainFile = main && file(main.name);
  const paused = cfg?.maintenanceMode ?? false;
  const unpublished = cfg?.downloads?.length === 0;

  // The home page's buttons add ?get, so one click there is enough. Removing it stops a refresh downloading again.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (cfg === undefined || !params.has("get")) return;
    params.delete("get");
    window.history.replaceState({}, "", `/download?${params}`);
    if (!main || paused || unpublished) return;
    setStarted(true);
    window.location.assign(href(main.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg]);

  if (paused || unpublished) {
    return (
      <div>
        <h1 className="section-title">Download Lumos</h1>
        <div className="notice err">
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
      </div>
    );
  }

  return (
    <div>
      <h1 className="section-title">Download Lumos</h1>
      <p className="section-sub">Free, with no account needed.</p>

      <div className="card dl-main">
        {main ? (
          <>
            <a className="btn btn-primary dl-button" href={href(main.name)} onClick={() => setStarted(true)}>
              Download for {OS_NAMES[main.os]}
            </a>
            <span className="mono dl-meta">
              {[mainFile && `v${cfg?.latestVersion}`, mainFile && fmtBytes(mainFile.size), main.fits]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </>
        ) : os === "mobile" ? (
          <>
            <h3>Open this page on your computer</h3>
            <p>Lumos is a desktop app for Windows, macOS and Linux.</p>
          </>
        ) : (
          <h3>Which system are you on?</h3>
        )}
        <p role="status">{started && "Your download is starting. If nothing happens, click the button again."}</p>
        <p className="dl-others">
          {main ? "Also for " : "Download for "}
          {(Object.keys(OS_NAMES) as DesktopOs[])
            .filter((o) => o !== os)
            .map((o, i) => (
              <span key={o}>
                {i > 0 && ", "}
                <a
                  href={href(defaultDownload(o).name)}
                  onClick={() => {
                    setOs(o); // show that system's steps too
                    setStarted(true);
                  }}
                >
                  {OS_NAMES[o]}
                </a>
              </span>
            ))}
        </p>
      </div>

      {isDesktop(os) && <FirstLaunch os={os} />}

      <details className="card dl-more">
        <summary>More formats and checksums</summary>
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
                  {d.install && <code className="mono dl-sha">{d.install}</code>}
                  {f && (
                    <span className="mono dl-sha">
                      SHA-256 {f.sha256.slice(0, 16)}…{" "}
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => {
                          void navigator.clipboard?.writeText(f.sha256).then(() => {
                            setCopiedSha(d.name);
                            window.setTimeout(() => setCopiedSha((c) => (c === d.name ? null : c)), 1800);
                          });
                        }}
                      >
                        {copiedSha === d.name ? "Copied" : "Copy"}
                      </button>
                    </span>
                  )}
                </div>
                <span className="mono dl-meta">{f && fmtBytes(f.size)}</span>
                <a className="btn btn-sm" href={href(d.name)} aria-label={`Download ${d.name}`}>
                  Download
                </a>
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}
