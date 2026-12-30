// Original built-in sample track for instant demo playback without Spotify or local audio files.
// Zero external URLs, zero copyrighted audio or lyrics.
import type { Line } from "./lrc";

export const SAMPLE_DURATION = 96;

export const SAMPLE_COLORS = ["#b06cd9", "#569ed6", "#ff2fb3"];

export const SAMPLE_ART =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
      <defs>
        <radialGradient id="a" cx="24%" cy="22%" r="72%">
          <stop offset="0%" stop-color="#ff2fb3"/>
          <stop offset="52%" stop-color="#6d28d9"/>
          <stop offset="100%" stop-color="#050509"/>
        </radialGradient>
        <radialGradient id="b" cx="80%" cy="78%" r="62%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.9"/>
          <stop offset="100%" stop-color="#050509" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="600" height="600" fill="url(#a)"/>
      <rect width="600" height="600" fill="url(#b)"/>
      <circle cx="300" cy="300" r="138" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
      <circle cx="300" cy="300" r="56" fill="rgba(5,5,9,0.45)" stroke="rgba(255,255,255,0.3)" stroke-width="1.5"/>
    </svg>`,
  );

export const SAMPLE_LINES: Line[] = [
  { t: 0, text: "Midnight glow • turns the room to glass" },
  { t: 6, text: "Golden star drifting over quiet water" },
  { t: 12, text: "Fire in my heart • loud bass echo" },
  { t: 18, text: "Moon and rain falling through the night" },
  { t: 24, text: "Time waits forever while we sing" },
  { t: 30, text: "♪" },
  { t: 36, text: "Every word lands right on the beat" },
  { t: 42, text: "Neon sky • lightning splits the dark" },
  { t: 48, text: "Eyes reflect the waves of silver light" },
  { t: 54, text: "Keep the sun warm until morning comes" },
  { t: 60, text: "Music pulls the shadows off the wall" },
  { t: 66, text: "♪" },
  { t: 72, text: "Hold this moment • never fade away" },
  { t: 78, text: "Crown of gold burning in the rain" },
  { t: 84, text: "Soft edge light breathing in the dark" },
  { t: 90, text: "Silent room • fading with the song" },
];
