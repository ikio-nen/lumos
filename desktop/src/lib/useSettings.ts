// Settings shared by both windows. Rust owns the saved copy and announces every change.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { DEFAULT_SETTINGS, migrateSettings, type AppSettings } from "../types";

/** Settings that also need a native call to take effect. */
const NATIVE: Partial<Record<keyof AppSettings, [command: string, arg: string]>> = {
  clickThrough: ["set_click_through", "enabled"],
  alwaysOnTop: ["set_always_on_top", "enabled"],
  autostart: ["set_autostart", "enabled"],
  keepAwake: ["set_keep_awake", "enabled"],
  monitorIndex: ["move_to_monitor", "index"],
};

const SAVE_EVERY_MS = 60;
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const latest = useRef(settings);
  const unsaved = useRef<Partial<AppSettings>>({});
  const timer = useRef<number | null>(null);
  const loaded = useRef(false);
  /** Whether the last save worked; null before the first one. */
  const [saved, setSaved] = useState<boolean | null>(null);
  const [systemReduces, setSystemReduces] = useState(REDUCED.matches);

  useEffect(() => {
    const update = () => setSystemReduces(REDUCED.matches);
    REDUCED.addEventListener("change", update);
    return () => REDUCED.removeEventListener("change", update);
  }, []);

  const apply = useCallback((next: AppSettings) => {
    latest.current = next;
    setSettings(next);
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (!loaded.current) return; // saving now would replace the user's file with defaults
    const change = unsaved.current;
    unsaved.current = {};
    try {
      await invoke("save_settings", { settings: latest.current });
      setSaved(true);
    } catch {
      unsaved.current = { ...change, ...unsaved.current }; // goes along with the next change
      setSaved(false);
    }
  }, []);

  useEffect(() => {
    // A change from the tray or the other window must not undo one still waiting to be saved.
    const receive = (raw: Partial<AppSettings>) => apply({ ...migrateSettings(raw), ...unsaved.current });
    void invoke<Partial<AppSettings>>("get_settings")
      .then((raw) => {
        loaded.current = true;
        receive(raw);
        if (Object.keys(unsaved.current).length) void flush();
      })
      .catch(() => {});
    const unlisten = listen<Partial<AppSettings>>("settings-changed", (e) => receive(e.payload));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [apply, flush]);

  const patch = useCallback(
    (change: Partial<AppSettings>) => {
      unsaved.current = { ...unsaved.current, ...change };
      apply({ ...latest.current, ...change });
      const native = (Object.keys(change) as (keyof AppSettings)[]).filter((key) => NATIVE[key]);
      if (native.length) {
        void flush().then(() => {
          for (const key of native) {
            const [command, arg] = NATIVE[key]!;
            void invoke(command, { [arg]: change[key] }).catch(() => {});
          }
        });
      } else {
        // Dragging a slider saves at a steady pace instead of on every pixel.
        timer.current ??= window.setTimeout(() => void flush(), SAVE_EVERY_MS);
      }
    },
    [apply, flush],
  );

  // What the windows draw with. "Reduce motion" is on if either Lumos or the system asks for it.
  const view = useMemo(
    () => (settings.reduceMotion || !systemReduces ? settings : { ...settings, reduceMotion: true }),
    [settings, systemReduces],
  );

  return { settings, view, patch, saved };
}
