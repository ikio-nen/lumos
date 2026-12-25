// The Song section: whether lyrics were found, fixes when they were not, chords, files and Spotify.
import { useRef, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { OS_TEXT } from "../lib/platform";
import { friendlyPlayerName } from "../lib/titleClean";
import type { Song } from "../lib/useSong";
import type { AppSettings } from "../types";
import { ChordsStrip } from "./ChordsPanel";
import { Timing } from "./Player";
import { Button, Group, Row, Switch } from "./ui";

function describe({ player, status, lyricsKind, diagnostics }: Song): [state: string, title: string, help: string] {
  if (!player.title && status && !status.readable) {
    return ["bad", "Lumos can't see what's playing", `${OS_TEXT.source} didn't answer. Restart your player, then check again.`];
  }
  if (!player.title) return ["idle", "Nothing playing", OS_TEXT.players];
  if (lyricsKind === "loading") return ["idle", "Finding lyrics", `Searching for ${player.title}`];
  if (lyricsKind === "words") return ["good", "Lyrics synced word by word", player.title];
  if (lyricsKind === "lines") return ["good", "Lyrics synced line by line", player.title];
  if (lyricsKind === "estimated") {
    return ["warn", "Lyrics found without timing", "Lines are spread evenly and may drift. Adjust the timing, or search for another version."];
  }
  if (diagnostics?.error && !diagnostics.hitCount) {
    return ["bad", "Couldn't reach the lyrics service", "Check your internet connection, then check again."];
  }
  return ["warn", "No lyrics found", "The title may be written differently. Search for it below."];
}

function Details({ song }: { song: Song }) {
  const { np, diagnostics: d, status } = song;
  if (!d) return null;
  const facts: [string, string][] = [
    ["Player", friendlyPlayerName(np?.sourceApp ?? status?.activePlayer)],
    ["Title it sent", [np?.title, np?.artist].filter(Boolean).join(", ") || "None"],
    ["Searched for", [d.cleanedTitle, d.cleanedArtist].filter(Boolean).join(", ")],
    ["Match", d.matchedTrack ? `${d.matchedTrack}, ${d.matchedArtist}` : `None of ${d.hitCount} results`],
    ["Source", d.transport === "cache" ? "Saved on this computer" : "LRCLIB"],
    ...(d.error ? ([["Last error", d.error]] as [string, string][]) : []),
  ];
  return (
    <details className="ui-details">
      <summary>Details</summary>
      <dl>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function SongPanel({
  song,
  settings,
  patch,
  chords,
  setChords,
}: {
  song: Song;
  settings: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  chords: boolean;
  setChords: (on: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [state, title, help] = describe(song);
  const searching = song.lyricsKind === "loading";

  const search = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim()) song.search(query.trim());
  };

  return (
    <>
      <div className={`song-state is-${state}`} role="status">
        <i aria-hidden="true" />
        <div>
          <strong>{title}</strong>
          <p>{help}</p>
        </div>
        {!searching && <Button onClick={song.checkAgain}>Check again</Button>}
      </div>
      <Details song={song} />

      <Group title="Timing">
        <Row label="Lyric timing" hint="If lyrics fall behind the singer, choose Earlier.">
          <Timing offsetMs={settings.syncOffsetMs} onChange={(syncOffsetMs) => patch({ syncOffsetMs })} />
        </Row>
        <Switch
          label="Reset timing for each song"
          checked={settings.resetSyncOnNextSong}
          onChange={(resetSyncOnNextSong) => patch({ resetSyncOnNextSong })}
        />
      </Group>

      <Group title="Find other lyrics">
        <form className="ui-field" onSubmit={search}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Artist and song"
            placeholder="Artist - Song"
          />
          <button type="submit" className="ui-button is-plain" disabled={!query.trim() || searching}>
            {searching ? "Searching" : "Search"}
          </button>
        </form>
      </Group>

      <Group title="Guitar chords">
        <Switch
          label="Show chords in full screen"
          hint="Needs lyrics with chords, or a sheet you add here."
          checked={chords}
          onChange={setChords}
        />
        {chords && (
          <>
            <ChordsStrip sheet={song.chordSheet} title={song.player.title} artist={song.player.artist} />
            <textarea
              className="ui-textarea"
              rows={3}
              value={song.chordText}
              onChange={(e) => song.writeChords(e.target.value)}
              aria-label="Chord sheet"
              placeholder="Paste chords, for example [Am]Today is gonna [F]be the [G]day"
            />
          </>
        )}
      </Group>

      <div
        className={`song-drop${dragging ? " is-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void song.openFiles([...e.dataTransfer.files]);
        }}
      >
        <Group
          title="Play your own file"
          hint={song.fileMessage ?? "Choose or drop a song, with .lrc lyrics or a chord sheet if you have them. Files stay on this computer."}
          action={<Button onClick={() => picker.current?.click()}>Choose files</Button>}
        />
        <input
          ref={picker}
          type="file"
          accept="audio/*,video/mp4,.lrc,.cho,.chopro,.crd,.chordpro,.mp3,.m4a,.flac,.wav,.ogg,.opus,.mp4"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void song.openFiles(files);
          }}
        />
      </div>

      <Group
        title="Spotify account"
        hint={
          linkFailed
            ? `Couldn't open your browser. Go to ${settings.portalUrl}`
            : "Optional. Songs you play in Spotify already work. Connecting shows your recently played songs on the Lumos website. You need the access token sent to your email."
        }
        action={
          <Button
            onClick={() => {
              setLinkFailed(false);
              void invoke("open_external_url", { url: settings.portalUrl }).catch(() => setLinkFailed(true));
            }}
          >
            Connect
          </Button>
        }
      >
        <details className="ui-details">
          <summary>What Lumos can read</summary>
          <p>
            The current song and position, and recently played songs. It can't change anything. Every option starts off, the connection is stored encrypted, and unlinking deletes it.
          </p>
          <div className="ui-field">
            <input
              type="url"
              value={settings.portalUrl}
              onChange={(e) => patch({ portalUrl: e.target.value })}
              aria-label="Connection address"
            />
          </div>
        </details>
      </Group>
    </>
  );
}
