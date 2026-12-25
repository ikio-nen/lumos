import { useState, type FormEvent } from "react";
import { navigate } from "../App";

export type AuthUser = { id: string; email: string; displayName: string | null };

export function LoginPage({
  user,
  onAuth,
}: {
  user: AuthUser | null;
  onAuth: (user: AuthUser | null) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">(() =>
    new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const nextPath = (() => {
    const raw = new URLSearchParams(window.location.search).get("next") || "/download";
    return raw.startsWith("/") ? raw : "/download";
  })();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(mode === "signup" && name.trim() ? { name: name.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        user?: AuthUser;
      };
      if (!res.ok || !data.ok || !data.user) {
        setErr(data.error || "Could not sign in. Please try again.");
        return;
      }
      onAuth(data.user);
      navigate(nextPath);
    } catch {
      setErr("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    onAuth(null);
  }

  if (user) {
    return (
      <div style={{ maxWidth: 460, margin: "40px auto" }}>
        <h1 className="section-title">Signed in</h1>
        <p className="section-sub">
          You&rsquo;re signed in as <strong>{user.email}</strong>. No invite token needed.
        </p>
        <div className="card" style={{ display: "grid", gap: 14 }}>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => navigate("/download")}>
              Go to Downloads
            </button>
            <button type="button" className="btn" onClick={() => navigate("/listen")}>
              Open Web Player
            </button>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void logout()} style={{ justifySelf: "start" }}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 460, margin: "32px auto" }}>
      <h1 className="section-title">
        {mode === "signup" ? "Create account" : "Sign in"}
      </h1>
      <p className="section-sub">
        Lumos is free and open source. Sign in with your email and password to download the installer — no invite token needed.
      </p>

      <div className="card">
        <div className="row" role="tablist" aria-label="Account mode" style={{ marginBottom: 18 }}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={`btn btn-sm${mode === "login" ? " btn-primary" : ""}`}
            onClick={() => {
              setMode("login");
              setErr(null);
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            className={`btn btn-sm${mode === "signup" ? " btn-primary" : ""}`}
            onClick={() => {
              setMode("signup");
              setErr(null);
            }}
          >
            Create account
          </button>
        </div>

        {err && (
          <div className="notice err" style={{ marginBottom: 14 }}>
            {err}
          </div>
        )}

        <form onSubmit={(e) => void submit(e)}>
          {mode === "signup" && (
            <div className="field">
              <label htmlFor="auth-name">Name (optional)</label>
              <input
                id="auth-name"
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              required
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={busy}>
            {busy ? "Please wait..." : mode === "signup" ? "Create account & continue" : "Sign in"}
          </button>
        </form>

        <p style={{ marginTop: 14, fontSize: 12.5, color: "var(--dim)" }}>
          Passwords are hashed with PBKDF2-SHA256 and a random salt. Lumos never sells data or tracks listening history.
        </p>
      </div>
    </div>
  );
}
