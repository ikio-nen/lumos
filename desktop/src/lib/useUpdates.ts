import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import tauriConf from "../../src-tauri/tauri.conf.json";
import { PLATFORM } from "./platform";

export const VERSION = tauriConf.version;
const SITE = "https://lumos.745482.xyz";

export function parseSemver(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, "").split("-")[0] ?? "";
  const parts = clean.split(".");
  if (parts.length !== 3) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return [nums[0], nums[1], nums[2]];
}

export function isNewer(remote: string, local: string): boolean {
  const r = parseSemver(remote);
  const l = parseSemver(local);
  if (!r || !l) return false;
  for (let i = 0; i < 3; i++) {
    if (r[i] !== l[i]) return r[i] > l[i];
  }
  return false;
}

export function useUpdates(portalUrl: string) {
  const [found, setFound] = useState<{ latest: string; notes: string } | null>(null);
  const [busy, setBusy] = useState<"checking" | "downloading" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [blockedAsCurrent, setBlockedAsCurrent] = useState(false);

  const origin = URL.canParse(portalUrl) ? new URL(portalUrl).origin : SITE;
  const latest = found?.latest ?? VERSION;
  const remoteNewer = found !== null && isNewer(found.latest, VERSION);
  const available = remoteNewer && !blockedAsCurrent;

  const check = useCallback(async () => {
    setBusy("checking");
    setMessage(null);
    setBlockedAsCurrent(false);
    try {
      const data = JSON.parse(await invoke<string>("http_get_json", { url: `${origin}/api/config` })) as {
        latestVersion?: string;
        releaseNotes?: string;
      };
      const cleanLatest = (data.latestVersion || VERSION).trim().replace(/^v/i, "");
      setFound({ latest: cleanLatest, notes: data.releaseNotes ?? "" });
    } catch {
      setMessage("Couldn't check for updates. Check your internet connection and try again.");
    } finally {
      setBusy(null);
    }
  }, [origin]);

  const openSite = () => {
    const url = `${origin}/download`;
    setMessage(null);
    void invoke("open_external_url", { url }).catch(() => setMessage(`Couldn't open your browser. Go to ${url}`));
  };

  const install = async () => {
    if (PLATFORM !== "windows") return openSite();
    setBusy("downloading");
    setMessage(null);
    try {
      await invoke<string>("download_and_run_update");
      setMessage("The installer is open. Close Lumos to finish updating.");
    } catch (err) {
      const text = String(err);
      if (/not newer than your version/i.test(text)) {
        setBlockedAsCurrent(true);
        setMessage(null);
      } else {
        setMessage(text);
      }
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    void check();
    // Once at launch; the Settings sheet has a button for later checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    available,
    blockedAsCurrent,
    remoteNewer,
    latest,
    notes: found?.notes ?? "",
    busy,
    message,
    checked: found !== null,
    check,
    install,
    openSite,
  };
}

export type Updates = ReturnType<typeof useUpdates>;
