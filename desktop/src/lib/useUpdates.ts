import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import tauriConf from "../../src-tauri/tauri.conf.json";
import { PLATFORM } from "./platform";

export const VERSION = tauriConf.version;
const SITE = "https://lumos.745482.xyz";

function isNewer(remote: string, local: string): boolean {
  return remote.replace(/^v/i, "").localeCompare(local, "en", { numeric: true }) > 0;
}

export function useUpdates(portalUrl: string) {
  const [found, setFound] = useState<{ latest: string; notes: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const origin = URL.canParse(portalUrl) ? new URL(portalUrl).origin : SITE;
  const available = found !== null && isNewer(found.latest, VERSION);

  const check = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const data = JSON.parse(await invoke<string>("http_get_json", { url: `${origin}/api/config` })) as {
        latestVersion?: string;
        releaseNotes?: string;
      };
      setFound({ latest: (data.latestVersion || VERSION).replace(/^v/i, ""), notes: data.releaseNotes ?? "" });
    } catch {
      setMessage("Couldn't check for updates. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }, [origin]);

  const install = async () => {
    if (PLATFORM !== "windows") {
      void invoke("open_external_url", { url: `${origin}/download` }).catch(() => {});
      return;
    }
    setBusy(true);
    setMessage("Downloading the update");
    try {
      await invoke<string>("download_and_run_update");
      setMessage("The installer is open. Close Lumos to finish updating.");
    } catch (err) {
      setMessage(String(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void check();
    // Once at launch; the settings page has a button for later checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { available, latest: found?.latest ?? VERSION, notes: found?.notes ?? "", busy, message, checked: found !== null, check, install, site: origin };
}
export type Updates = ReturnType<typeof useUpdates>;
