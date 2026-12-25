// The genre of the playing song, looked up only while something needs it.
import { useEffect, useState } from "react";
import { findOnItunes } from "./lrclib";

export function useGenre(title: string, artist: string, enabled: boolean): string | null {
  const key = enabled && title ? `${artist}|${title}` : "";
  const [found, setFound] = useState<{ key: string; genre: string | null }>({ key: "", genre: null });
  useEffect(() => {
    if (!key) return;
    let live = true;
    void findOnItunes(title, artist).then(({ genre }) => {
      if (live) setFound({ key, genre });
    });
    return () => {
      live = false;
    };
  }, [key, title, artist]);
  return found.key === key ? found.genre : null; // never the previous song's genre
}
