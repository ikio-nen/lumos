import { useEffect, useState, type CSSProperties } from "react";
import { LandingPage } from "./pages/LandingPage";
import { DownloadPage } from "./pages/DownloadPage";
import { AdminPage } from "./pages/AdminPage";
import { DocsPage } from "./pages/DocsPage";
import { ListenPage } from "./pages/ListenPage";

export type Route = "/" | "/download" | "/listen" | "/docs" | "/admin";

function normalizePath(pathname: string): Route {
  if (pathname.startsWith("/download")) return "/download";
  if (pathname.startsWith("/listen")) return "/listen";
  if (pathname.startsWith("/docs")) return "/docs";
  if (pathname.startsWith("/admin")) return "/admin";
  return "/";
}

export function navigate(to: string) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => normalizePath(window.location.pathname));
  const [accent, setAccent] = useState<string[]>(["#ff2fb3", "#8f3dff", "#ff6a3d"]);
  const [intense, setIntense] = useState(false);
  const [lowGpu, setLowGpu] = useState(false);

  useEffect(() => {
    const onPop = () => setRoute(normalizePath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const rimStyle = {
    "--accent-1": accent[0] ?? "#ff2fb3",
    "--accent-2": accent[1] ?? "#8f3dff",
    "--accent-3": accent[2] ?? "#ff6a3d",
  } as CSSProperties;

  const link = (href: Route, label: string) => (
    <a
      href={href}
      className={route === href ? "active" : ""}
      onClick={(e) => {
        e.preventDefault();
        navigate(href);
      }}
    >
      {label}
    </a>
  );

  return (
    <>
      <div
        className={`ambient-rim${intense ? " intense" : ""}${lowGpu ? " low-gpu" : ""}`}
        style={rimStyle}
        aria-hidden="true"
      />
      <div className="shell">
        <header className="nav">
          <a
            href="/"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
          >
            <img src="/icon.svg" alt="" />
            lumos.
          </a>
          <nav className="nav-links" aria-label="Primary">
            {link("/download", "download")}
            {link("/listen", "listen")}
            {link("/docs", "docs")}
          </nav>
        </header>

        <main className="main">
          {route === "/" && (
            <LandingPage onPalette={setAccent} onPlayingChange={setIntense} />
          )}
          {route === "/download" && <DownloadPage onPalette={setAccent} />}
          {route === "/listen" && (
            <ListenPage
              onPalette={setAccent}
              onPlayingChange={setIntense}
              lowGpu={lowGpu}
              onLowGpuChange={setLowGpu}
            />
          )}
          {route === "/docs" && <DocsPage />}
          {route === "/admin" && <AdminPage />}
        </main>

        <footer className="footer">
          <span>lumos. · MIT licence · derived from VedSoni-dev/backlit · not affiliated with Lumn, Verci, or Spotify</span>
          <span>fullscreen. no video. just music.</span>
        </footer>
      </div>
    </>
  );
}
