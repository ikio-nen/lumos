// What is playing, its lyrics, artwork colours and chords, from another player or a local file.
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { parseBlob } from "music-metadata";
import type { Playback } from "../components/Player";
import type { AppSettings, AudioBands, NowPlayingPayload, SmtcStatus } from "../types";
import { parseChordPro, type ParsedChordSheet } from "./chords";
import { guessFromFilename, parseLrc, withWords, type Line } from "./lrc";
import { fetchCoverFromItunes, lookupLyricsAndArt, type LyricsDiagnostics } from "./lrclib";
import { PLATFORM } from "./platform";
import { usePlayerArt, ZERO_BANDS, type LocalTrackEvent } from "./playback";
import { cleanMediaMetadata, isBrowserPlayer } from "./titleClean";
import { useGenre } from "./useGenre";

export type LyricsKind = "words" | "lines" | "estimated" | "none" | "loading";

const AUDIO_FILE = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm)$/i;
const CHORD_FILE = /\.(cho|chopro|crd|chordpro)$/i;
/** Marks our own playback in the system's media controls. The native readers skip it; keep in step with smtc.rs. */
const OWN_ALBUM = "Lumos local file";
/** On Windows, Spotify's thumbnail bakes a large logo bar under the cover. */
const hasLogoBar = (song: NowPlayingPayload) => PLATFORM === "windows" && /spotify/i.test(song.sourceApp ?? "");

export function useSong(settings: AppSettings, patch: (change: Partial<AppSettings>) => void, showChords: () => void) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioLevelRef = useRef(0);
  const audioBandsRef = useRef<AudioBands>({ ...ZERO_BANDS });
  const lookupKey = useRef("");
  const fileRef = useRef<Omit<LocalTrackEvent, "position" | "playing"> | null>(null);
  const otherPlaying = useRef(false);
  /** Lyrics the user gave us with the file. They win over looked-up ones, except for a search by hand. */
  const ownLines = useRef<Line[] | null>(null);
  const opened = useRef(0);

  const [np, setNp] = useState<NowPlayingPayload | null>(null);
  const [local, setLocal] = useState<LocalTrackEvent | null>(null);
  const [status, setStatus] = useState<SmtcStatus | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [lyricsKind, setLyricsKind] = useState<LyricsKind>("none");
  const [diagnostics, setDiagnostics] = useState<LyricsDiagnostics | null>(null);
  const [artColors, setArtColors] = useState<string[] | null>(null);
  const [artEdges, setArtEdges] = useState<string[] | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [chordText, setChordText] = useState("");
  const [chordSheet, setChordSheet] = useState<ParsedChordSheet | null>(null);

  const refreshStatus = useCallback(() => {
    void invoke<SmtcStatus>("get_smtc_status").then(setStatus).catch(() => {});
  }, []);

  const playerArt = usePlayerArt(local ? null : (np?.thumbnailDataUrl ?? null), setArtColors, setArtEdges);

  /** Tell the overlay about the local file, now and whenever it plays, pauses or jumps. */
  const announceFile = useCallback(() => {
    const audio = audioRef.current;
    if (!fileRef.current || !audio) return;
    const track: LocalTrackEvent = { ...fileRef.current, position: audio.currentTime, playing: !audio.paused };
    setLocal(track);
    void emit("local-track", track).catch(() => {});
  }, []);

  /** Close the local file, here and in the overlay. */
  const closeFile = useCallback(() => {
    const audio = audioRef.current;
    if (!fileRef.current || !audio) return;
    fileRef.current = null; // first, so the pause event below announces nothing
    ownLines.current = null;
    audio.pause();
    URL.revokeObjectURL(audio.src);
    audio.removeAttribute("src");
    audio.load();
    if (navigator.mediaSession) navigator.mediaSession.metadata = null;
    setLocal(null);
    void emit("local-track", null).catch(() => {});
  }, []);

  useEffect(() => {
    void invoke<NowPlayingPayload | null>("get_now_playing")
      .then((p) => {
        if (!p) return;
        otherPlaying.current = p.playing;
        setNp(p);
      })
      .catch(() => {});
    const unlistenNp = listen<NowPlayingPayload>("now-playing", ({ payload }) => {
      setNp((prev) => {
        const sameSong =
          prev && prev.title === payload.title && prev.artist === payload.artist && prev.sourceApp === payload.sourceApp;
        return { ...payload, thumbnailDataUrl: payload.thumbnailDataUrl ?? (sameSong ? prev.thumbnailDataUrl : null) };
      });
      // Another player takes over when it starts, or when our file is paused while it plays.
      const started = payload.playing && !otherPlaying.current;
      otherPlaying.current = payload.playing;
      if (started || (payload.playing && audioRef.current?.paused)) closeFile();
    });
    const unlistenLevel = listen<number>("audio-level", (e) => {
      audioLevelRef.current = Math.max(0, Math.min(1, e.payload));
    });
    const unlistenBands = listen<AudioBands>("audio-bands", ({ payload }) => {
      audioBandsRef.current = payload;
      audioLevelRef.current = Math.max(0, Math.min(1, payload.level));
    });
    return () => {
      void unlistenNp.then((stop) => stop()).catch(() => {});
      void unlistenLevel.then((stop) => stop()).catch(() => {});
      void unlistenBands.then((stop) => stop()).catch(() => {});
    };
  }, [closeFile]);

  useEffect(refreshStatus, [np?.sourceApp, refreshStatus]);

  const lookup = useCallback(
    (
      title: string,
      artist: string,
      song: Pick<NowPlayingPayload, "duration" | "thumbnailDataUrl" | "sourceApp"> | null,
      byHand = false,
    ) => {
      const key = lookupKey.current;
      if (byHand) ownLines.current = null;
      setLyricsKind(ownLines.current ? "lines" : "loading");
      void lookupLyricsAndArt({
        title,
        artist,
        duration: song?.duration ?? 0,
        embeddedArt: song?.thumbnailDataUrl ?? null,
        isBrowser: isBrowserPlayer(song?.sourceApp) || byHand,
        bypassCache: byHand,
      }).then((found) => {
        if (lookupKey.current !== key) return; // the song changed while we were searching
        const file = fileRef.current;
        const lines = ownLines.current ?? found.lines;
        setLines(lines);
        setLyricsKind(ownLines.current ? "lines" : found.kind);
        setDiagnostics(found.diagnostics ?? null);
        const colors = !file && playerArt.current ? null : found.colors;
        if (file || !playerArt.current) {
          if (colors?.length) setArtColors(colors);
          setArtEdges(!file && found.edgeColors?.length === 4 ? found.edgeColors : null);
          if (found.artUrl && /^https?:\/\//i.test(found.artUrl)) setCoverUrl(found.artUrl);
        }
        if (file) {
          Object.assign(file, { lines, colors: colors ?? file.colors });
          announceFile();
        } else if (byHand) void emit("manual-lyrics-override", { lines: found.lines, colors }).catch(() => {});
      });
    },
    [announceFile, playerArt],
  );

  useEffect(() => {
    if (!np?.title || local) return;
    const song = cleanMediaMetadata(np.title, np.artist);
    const key = `${song.artist}|${song.title}`.toLowerCase();
    if (key === lookupKey.current) return;
    lookupKey.current = key;
    setLines([]);
    setDiagnostics(null);
    setCoverUrl(null);
    if (settings.resetSyncOnNextSong && settings.syncOffsetMs !== 0) patch({ syncOffsetMs: 0 });
    lookup(song.title, song.artist, np);
    if (hasLogoBar(np)) {
      void fetchCoverFromItunes(song.title, song.artist).then((url) => {
        if (lookupKey.current === key && url) setCoverUrl(url);
      });
    }
  }, [np, local, lookup, patch, settings.resetSyncOnNextSong, settings.syncOffsetMs]);

  // Use chords written inside the lyrics unless the user gave us a sheet.
  useEffect(() => {
    if (chordText.trim() || !lines.length) return;
    const found = parseChordPro(lines.map((l) => l.text).join("\n"));
    setChordSheet(found.chords.length > 0 ? found : null);
  }, [lines, chordText]);

  const writeChords = useCallback((text: string) => {
    setChordText(text);
    setChordSheet(text.trim() ? parseChordPro(text) : null);
  }, []);

  const openFiles = useCallback(
    async (files: File[]) => {
      const media = files.find((f) => f.type.startsWith("audio/") || AUDIO_FILE.test(f.name));
      const lrc = files.find((f) => /\.lrc$/i.test(f.name));
      const chords = files.find((f) => CHORD_FILE.test(f.name));
      if (chords) {
        writeChords(await chords.text());
        showChords();
        setFileMessage(`Chords added from ${chords.name}`);
      }
      const lrcLines = lrc ? withWords(parseLrc(await lrc.text())) : null;
      if (!media) {
        if (lrcLines && fileRef.current) {
          ownLines.current = fileRef.current.lines = lrcLines;
          setLines(lrcLines);
          setLyricsKind("lines");
          announceFile();
          setFileMessage(`Lyrics added from ${lrc!.name}`);
        } else if (lrcLines) {
          setFileMessage("Add the song file together with its .lrc lyrics.");
        } else if (!chords) {
          setFileMessage("Lumos can't open that file. Choose a song, .lrc lyrics or a chord sheet.");
        }
        return;
      }

      const opening = ++opened.current;
      setFileMessage(`Opening ${media.name}`);
      let { title, artist } = guessFromFilename(media.name);
      let duration = 0;
      let artUrl: string | null = null;
      let genre: string | null = null;
      try {
        const tags = await parseBlob(media, { duration: true, skipPostHeaders: true });
        title = tags.common.title?.trim() || title;
        artist = tags.common.artist?.trim() || artist;
        duration = tags.format.duration ?? 0;
        genre = tags.common.genre?.[0]?.trim() || null;
        const picture = tags.common.picture?.[0];
        if (picture) {
          artUrl = URL.createObjectURL(
            new Blob([new Uint8Array(picture.data)], { type: picture.format || "image/jpeg" }),
          );
        }
      } catch {
        // No readable tags: the file name has to do.
      }

      const audio = audioRef.current;
      if (!audio || opened.current !== opening) return; // a newer file was opened meanwhile
      lookupKey.current = `file|${opening}`;
      ownLines.current = lrcLines;
      fileRef.current = { title, artist, duration, lines: lrcLines ?? [], artUrl, colors: null, genre };
      setLines(lrcLines ?? []);
      setDiagnostics(null);
      setCoverUrl(null);
      setArtEdges(null);
      if (audio.src.startsWith("blob:")) URL.revokeObjectURL(audio.src);
      if (navigator.mediaSession) {
        navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album: OWN_ALBUM });
      }
      audio.src = URL.createObjectURL(media);
      const started = audio.play();
      announceFile();
      lookup(title, artist, { duration, thumbnailDataUrl: artUrl, sourceApp: null });
      let message = `Playing ${media.name}`;
      try {
        await started;
      } catch {
        message = `This computer can't play ${media.name}. Try an MP3 or M4A file.`;
      }
      if (opened.current === opening) setFileMessage(message);
    },
    [announceFile, lookup, showChords, writeChords],
  );

  const act = useCallback(
    (action: "prev" | "toggle" | "next") => {
      const audio = audioRef.current;
      if (!local || !audio) return void invoke("smtc_control", { action }).catch(() => {});
      if (action !== "toggle") audio.currentTime += action === "next" ? 10 : -10;
      else if (audio.paused) void audio.play().catch(() => {});
      else audio.pause();
    },
    [local],
  );

  const cleaned = np?.title ? cleanMediaMetadata(np.title, np.artist) : null;
  const { title = "", artist = "" } = local ?? cleaned ?? {};
  const foundGenre = useGenre(title, artist, settings.fontPack === "auto" && !local?.genre);
  const player: Playback = local
    ? {
        title: local.title,
        artist: local.artist,
        art: local.artUrl,
        playing: local.playing,
        duration: local.duration || audioRef.current?.duration || 0,
        position: () => audioRef.current?.currentTime ?? 0,
        act,
        seek: (seconds) => {
          if (audioRef.current) audioRef.current.currentTime = seconds;
        },
      }
    : {
        title: cleaned?.title ?? "",
        artist: cleaned?.artist || np?.album || "",
        art: (np && hasLogoBar(np) && coverUrl) || np?.thumbnailDataUrl || coverUrl,
        playing: Boolean(np?.playing),
        duration: np?.duration ?? 0,
        position: () => (np ? np.position + (np.playing ? Math.max(0, (Date.now() - np.updatedAtMs) / 1000) : 0) : 0),
        act,
      };

  const fileSong = local && { duration: local.duration, thumbnailDataUrl: local.artUrl, sourceApp: null };

  return {
    audio: { ref: audioRef, onPlay: announceFile, onPause: announceFile, onSeeked: announceFile },
    audioLevelRef,
    audioBandsRef,
    np,
    local,
    player,
    genre: local?.genre ?? foundGenre,
    status,
    lines,
    lyricsKind,
    diagnostics,
    artColors,
    artEdges,
    fileMessage,
    openFiles,
    chordText,
    chordSheet,
    writeChords,
    checkAgain: () => {
      refreshStatus();
      if (local ? !ownLines.current : cleaned) lookup(title, artist, fileSong ?? np, true);
    },
    search: (query: string) => {
      const [first, ...rest] = query.split(/\s+[-–—]\s+/);
      const title = rest.length ? rest.join(" - ") : first;
      lookup(title.trim(), rest.length ? first.trim() : "", fileSong ?? np, true);
    },
  };
}
export type Song = ReturnType<typeof useSong>;
