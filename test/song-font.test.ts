import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fontFor } from "../desktop/src/lib/songFont.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Auto picks a font from the song's genre", () => {
  const expected: Record<string, string[]> = {
    dela: ["Trap", "UK Drill", "Experimental"],
    oswald: ["Metal", "Heavy Metal", "Death Metal/Black Metal"],
    round: ["Children's Music"],
    sacramento: ["Holiday", "Christmas: Pop", "Easy Listening"],
    dmsans: ["Ambient", "New Age"],
    bebas: ["Hip-Hop/Rap", "Hip-Hop", "Alternative Rap", "Underground Rap"],
    poppins: ["Alternative", "Indie Rock", "Indie Pop", "Lo-Fi"],
    righteous: ["R&B/Soul", "Contemporary R&B", "Funk", "Disco"],
    marker: ["Rock", "Punk", "Hard Rock", "Pop/Rock"],
    grotesk: ["Electronic", "Dance", "House", "Techno", "Jungle/Drum'n'bass"],
    serif: ["Classical", "Jazz", "Blues", "Soundtrack"],
    caveat: ["Country", "Singer/Songwriter", "Contemporary Folk"],
    montserrat: ["Pop", "K-Pop", "Latin", "Bollywood", "Regional Indian"],
  };
  for (const [font, genres] of Object.entries(expected)) {
    for (const genre of genres) assert.equal(fontFor("sing", "auto", genre), font, genre);
  }
});

test("an unknown genre keeps the font of the lyric style", () => {
  for (const genre of [null, undefined, "", "Worldwide", "Dancehall"]) {
    assert.equal(fontFor("sing", "auto", genre), "calm");
    assert.equal(fontFor("poster", "auto", genre), "poster");
    assert.equal(fontFor("thread", "auto", genre), "mono");
  }
});

test("a chosen font beats the genre", () => {
  assert.equal(fontFor("sing", "caveat", "Metal"), "caveat");
});

test("every font in the app and on the site has its styles and files", () => {
  const ids = (source: string, list: string) =>
    [...source.split(`const ${list}`)[1].split("];")[0].matchAll(/id: "(\w+)"/g)].map((m) => m[1]);
  const app = ids(read("desktop/src/lib/options.ts"), "FONTS").filter((id) => id !== "auto");
  assert.equal(app.length, 16);
  assert.deepEqual(ids(read("src/pages/LandingPage.tsx"), "FONT_PACKS"), app);

  for (const [css, files] of [["desktop/src/styles.css", "desktop/public"], ["src/styles.css", "public"]]) {
    const styles = read(css);
    const faces = new Map(
      [...styles.matchAll(/font-family: ("[^"]+");\s+src: url\("([^"]+)"\)/g)].map((m) => [m[1], m[2]]),
    );
    for (const id of app) {
      const family = styles.match(new RegExp(`\\.fp-${id} \\{\\s*(?:--fp-family|font-family): ("[^"]+")`))?.[1];
      assert.ok(family && faces.has(family), `${css}: ${id}`);
      assert.ok(existsSync(new URL(`../${files}${faces.get(family)}`, import.meta.url)), `${files}: ${family}`);
    }
  }
});
