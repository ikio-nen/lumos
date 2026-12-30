import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { OS_TEXT, PLATFORM } from "../lib/platform";
import { VERSION, type Updates } from "../lib/useUpdates";
import type { AppSettings, MonitorInfo } from "../types";
import { Button, Group, Row, Switch } from "./ui";

export function SettingsPanel({
  settings,
  patch,
  updates,
}: {
  settings: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  updates: Updates;
}) {
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    void invoke<MonitorInfo[]>("list_monitors").then(setMonitors).catch(() => {});
  }, []);

  const updateText =
    updates.busy === "downloading"
      ? `Downloading v${updates.latest}…`
      : updates.busy
        ? "Checking for updates…"
        : updates.blockedAsCurrent
          ? `Current: v${VERSION} · Already installed`
          : updates.available
            ? `Update available: v${updates.latest} (Current: v${VERSION})`
            : updates.checked
              ? `Version v${VERSION} is up to date.`
              : `Current: v${VERSION}`;

  return (
    <>
      <Group title="Overlay">
        <Row label="Display">
          <select
            className="ui-select"
            aria-label="Display"
            value={settings.monitorIndex}
            onChange={(e) => patch({ monitorIndex: Number(e.target.value) })}
          >
            {monitors.map((m) => (
              <option key={m.index} value={m.index}>
                {/^Monitor #/.test(m.name) ? `Display ${m.index + 1}` : m.name} ({m.width} × {m.height})
                {m.primary ? ", main" : ""}
              </option>
            ))}
          </select>
        </Row>
        <Switch
          label="Click through the overlay"
          hint="Clicks reach the app underneath. Ctrl+Shift+L"
          checked={settings.clickThrough}
          onChange={(clickThrough) => patch({ clickThrough })}
        />
        <Switch
          label="Keep the overlay above other windows"
          checked={settings.alwaysOnTop}
          onChange={(alwaysOnTop) => patch({ alwaysOnTop })}
        />
        <Switch
          label="Show exit button when cursor moves"
          hint="Fades in at the top center while moving the mouse, away from window close buttons."
          checked={settings.showExitButton}
          onChange={(showExitButton) => patch({ showExitButton })}
        />
      </Group>

      <Group title="Computer">
        <Switch label={OS_TEXT.startup} checked={settings.autostart} onChange={(autostart) => patch({ autostart })} />
        <Switch
          label="Keep the screen awake while Lumos is open"
          checked={settings.keepAwake}
          onChange={(keepAwake) => patch({ keepAwake })}
        />
        <Switch
          label="Use less graphics power"
          hint="For games and older computers. Turns off moving glow and effects."
          checked={settings.gameModeLowGpu}
          onChange={(gameModeLowGpu) => patch({ gameModeLowGpu })}
        />
        <Switch
          label="Reduce motion"
          hint={
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "Your system has animations turned off, so motion and beat glow are paused."
              : "Also on when your system asks for it."
          }
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => patch({ reduceMotion })}
        />
        <Row label="Saved lyrics" hint="Lumos keeps lyrics it found, so they load at once next time.">
          <Button
            disabled={cleared}
            onClick={() => void invoke("clear_cache_cmd").then(() => setCleared(true)).catch(() => {})}
          >
            {cleared ? "Cleared" : "Clear"}
          </Button>
        </Row>
      </Group>

      <Group title="Shortcuts anywhere">
        <dl className="ui-keys">
          <div>
            <dt>Show or hide the overlay</dt>
            <dd>
              <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>B</kbd>
            </dd>
          </div>
          <div>
            <dt>Click through on or off</dt>
            <dd>
              <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>L</kbd>
            </dd>
          </div>
          <div>
            <dt>Quit Lumos</dt>
            <dd>
              <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Q</kbd>
            </dd>
          </div>
        </dl>
      </Group>

      <Group title="Updates">
        <Row label={<span role="status">{updateText}</span>} hint={updates.message}>
          {updates.available ? (
            <Button kind="primary" disabled={updates.busy !== null} onClick={() => void updates.install()}>
              {PLATFORM === "windows" ? "Download and install" : "Get the update"}
            </Button>
          ) : (
            <Button disabled={updates.busy !== null} onClick={() => void updates.check()}>
              Check now
            </Button>
          )}
        </Row>
        <Row label="Lumos website">
          <Button onClick={updates.openSite}>Open</Button>
        </Row>
      </Group>

      <Group title="Quit">
        <Row label="Close Lumos and the overlay">
          <Button onClick={() => void invoke("quit_app").catch(() => {})}>Quit Lumos</Button>
        </Row>
      </Group>
    </>
  );
}
