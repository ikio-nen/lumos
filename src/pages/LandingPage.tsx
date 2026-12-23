import { useState, type FormEvent } from "react";
import { navigate } from "../App";

export function LandingPage() {
  const [token, setToken] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const t = token.trim();
    navigate(t ? `/download?token=${encodeURIComponent(t)}` : "/download");
  }

  return (
    <>
      <section className="hero">
        <h1>lumos.</h1>
        <p className="lead">your screen glows with the song. lyrics, word by word.</p>
        <form className="pill-form" onSubmit={onSubmit}>
          <input
            className="pill-input"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="your access token"
            aria-label="Your access token"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn btn-primary">
            download windows
          </button>
        </form>
        <p className="micro">fullscreen · click-through · no video · just music</p>
      </section>

      <section className="grid-3">
        <div className="card">
          <h3>SMTC + WASAPI</h3>
          <p>
            Detects Spotify, Chrome, VLC, and Windows media sessions in under 2 seconds. Edge light
            pulses with WASAPI loopback — zero audio ever recorded.
          </p>
        </div>
        <div className="card">
          <h3>Word-by-word lyrics</h3>
          <p>
            Pulls synced lyrics from LRCLIB or your local <span className="mono">.lrc</span> file,
            with drift correction and offline caching so lines stay locked.
          </p>
        </div>
        <div className="card">
          <h3>Invite-only linking</h3>
          <p>
            Open source (MIT) and free to run on Cloudflare&apos;s free tier. Nobody can download
            or link Spotify until they enter the token issued to their email.
          </p>
        </div>
      </section>
    </>
  );
}
