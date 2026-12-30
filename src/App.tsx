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

  const link = (href: Route, label: string) => (
    <a
      href={href}
      className={route === href ? "active" : ""}
      aria-current={route === href ? "page" : undefined}
      onClick={(e) => {
        e.preventDefault();
        navigate(href);
      }}
    >
      {label}
    </a>
  );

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
      <div className="shell">
        <header className={`nav-sticky${scrolled ? " is-scrolled" : ""}`}>
          <div className="nav nav-segmented">
            <a
              href="/"
              className="brand"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
            >
              <img src="/icon.svg" alt="" />
              Lumos
            </a>
            <nav className="nav-links" aria-label="Primary">
              {link("/download", "Download")}
              {link("/listen", "Listen")}
              {link("/docs", "Docs")}
              {link("/login", user ? (user.displayName || user.email.split("@")[0]) : "Sign in")}
              <button
                type="button"
                role="switch"
                aria-checked={theme === "light"}
                aria-label="Light theme"
                title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
                className="theme-toggle"
                onClick={toggleTheme}
              >
                {theme === "light" ? "Dark" : "Light"}
              </button>
            </nav>
          </div>
        </header>

        <main className={`main${route === "/" ? " main-landing" : ""}`}>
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
