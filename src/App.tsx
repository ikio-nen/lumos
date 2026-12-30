import { useEffect, useState, type CSSProperties } from "react";
import { LandingPage } from "./pages/LandingPage";
import { DownloadPage } from "./pages/DownloadPage";
import { AdminPage } from "./pages/AdminPage";
import { DocsPage } from "./pages/DocsPage";
import { ListenPage } from "./pages/ListenPage";
import { LoginPage, type AuthUser } from "./pages/LoginPage";

export type Route = "/" | "/download" | "/listen" | "/docs" | "/login" | "/admin";

function normalizePath(pathname: string): Route {
  if (pathname.startsWith("/download")) return "/download";
  if (pathname.startsWith("/listen")) return "/listen";
  if (pathname.startsWith("/docs")) return "/docs";
  if (pathname.startsWith("/login")) return "/login";
  if (pathname.startsWith("/admin")) return "/admin";
  return "/";
}

export function navigate(to: string) {
  window.history.pushState({}, "", to);
  window.scrollTo({ top: 0, behavior: "instant" });
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => normalizePath(window.location.pathname));
  const [accent, setAccent] = useState<string[]>(["#b06cd9", "#c95b7a", "#e8d8f5"]);
  const [intense, setIntense] = useState(false);
  const [lowGpu, setLowGpu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("lumos:theme");
    return saved === "light" ? "light" : "dark";
  });
  const [wiping, setWiping] = useState<"dark" | "light" | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("lumos:theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f5f4f0" : "#080809");
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      setTheme(next);
      return;
    }
    setWiping(next);
    window.setTimeout(() => setTheme(next), 280);
    window.setTimeout(() => setWiping(null), 640);
  };

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ok?: boolean; user?: AuthUser | null } | null) => {
        if (d?.ok) setUser(d.user ?? null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(normalizePath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const rimStyle = {
    "--accent-1": accent[0] ?? "#b06cd9",
    "--accent-2": accent[1] ?? "#c95b7a",
    "--accent-3": accent[2] ?? "#e8d8f5",
  } as CSSProperties;

  return (
    <div className="app-root" style={rimStyle}>
      <div
        className={`ambient-rim${intense ? " intense" : ""}${lowGpu ? " low-gpu" : ""}`}
        aria-hidden="true"
      >
        <div className="ar-wash ar-t" />
        <div className="ar-wash ar-b" />
        <div className="ar-wash ar-l" />
        <div className="ar-wash ar-r" />
        <div className="ar-rim" />
      </div>
      {wiping && <div className={`theme-wipe to-${wiping}`} aria-hidden="true" />}
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div className="shell">
        <header className={`nav-sticky nav-fixed${scrolled ? " is-scrolled" : ""}`}>
          <div className="nav nav-segmented">
            <a
              href="/"
              className="brand nav-cell nav-cell-brand"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
            >
              <img src="/icon.svg" alt="" />
              <span>Lumos</span>
            </a>
            <nav className="nav-links" aria-label="Primary">
              <a
                href="/listen"
                className={`nav-cell${route === "/listen" ? " active" : ""}`}
                aria-current={route === "/listen" ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/listen");
                }}
              >
                Listen
              </a>
              <a
                href="/docs"
                className={`nav-cell${route === "/docs" ? " active" : ""}`}
                aria-current={route === "/docs" ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/docs");
                }}
              >
                Docs
              </a>
              <a
                href="/login"
                className={`nav-cell${route === "/login" ? " active" : ""}`}
                aria-current={route === "/login" ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/login");
                }}
              >
                {user ? (user.displayName || user.email.split("@")[0]) : "Sign in"}
              </a>
              <a
                href="/download"
                className={`nav-cell nav-cell-download${route === "/download" ? " active" : ""}`}
                aria-current={route === "/download" ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/download");
                }}
              >
                <span className="nav-sweep-label">Download</span>
              </a>
              <button
                type="button"
                role="switch"
                aria-checked={theme === "light"}
                aria-label="Light theme"
                title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
                className="theme-toggle nav-cell nav-cell-theme"
                onClick={toggleTheme}
              >
                {theme === "light" ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                )}
                <span className="theme-toggle-text">{theme === "light" ? "Dark" : "Light"}</span>
              </button>
            </nav>
          </div>
        </header>

        <main id="main-content" className={`main${route === "/" ? " main-landing" : ""}`} tabIndex={-1}>
          {route === "/" && (
            <LandingPage onPalette={setAccent} onPlayingChange={setIntense} />
          )}
          {route === "/download" && <DownloadPage />}
          {route === "/login" && <LoginPage user={user} onAuth={setUser} />}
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

        <footer className="footer-wrap">
          <div className="footer">
            <span>Lumos is free under the MIT licence. Not affiliated with Lumn, Verci, or Spotify.</span>
          </div>
          {route === "/" && (
            <div className="footer-wordmark" aria-hidden="true">
              Lumos
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
