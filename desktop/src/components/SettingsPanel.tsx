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
  overlayShown,
  onToggleOverlay,
  onOpenGuide,
  theme = "dark",
  onToggleTheme,
}: {
  settings: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  updates: Updates;
  overlayShown?: boolean;
  onToggleOverlay?: (visible: boolean) => void;
  onOpenGuide?: () => void;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
}) {
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    void invoke<MonitorInfo[]>("list_monitors").then(setMonitors).catch(() => {});
  }, []);

  const updateHeading =
    updates.busy === "downloading"
      ? "Downloading update…"
      : updates.busy === "checking"
        ? "Checking for updates…"
        : updates.blockedAsCurrent
          ? `You're on the latest signed build (v${VERSION}).`
          : updates.available
            ? `Version v${updates.latest} is available.`
            : updates.checked
              ? `Version v${VERSION} is up to date.`
              : `Installed version v${VERSION}.`;

  const updateDetail = updates.blockedAsCurrent
    ? `The server listed v${updates.latest}, but its signed package is not newer than v${VERSION}.`
    : updates.message;

  return (
    <div className="pf-settings-cards">
      <section className="pf-card">
        <Group title="Overlay & Display">
          {typeof overlayShown === "boolean" && onToggleOverlay && (
            <Switch
              label="Show overlay"
              hint="Displays live lyrics and edge glow on your desktop."
              checked={overlayShown}
              onChange={onToggleOverlay}
            />
          )}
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
      </section>

      <section className="pf-card">
        <Group title="Computer & Performance">
          {onToggleTheme && (
            <Switch
              label="Light theme"
              hint="Sweeps chrome between dark obsidian and alabaster light while keeping album glow vivid."
              checked={theme === "light"}
              onChange={() => onToggleTheme()}
            />
          )}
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
          {onOpenGuide && (
            <Row label="Quick guide" hint="Walk through lyric styles, light moves, and fullscreen controls.">
              <Button icon="help" onClick={onOpenGuide}>
                Open guide
              </Button>
            </Row>
          )}
        </Group>
      </section>

      <section className="pf-card">
        <Group title="Updates">
          <div className="pf-update-meta" aria-label="Version information">
            <span className="pf-ver-pill">Current: v{VERSION}</span>
            <span className="pf-ver-pill">
              Latest: {updates.checked ? `v${updates.latest}` : updates.busy === "checking" ? "…" : "—"}
            </span>
          </div>
          <Row label={<span role="status">{updateHeading}</span>} hint={updateDetail}>
            {updates.available ? (
              <Button kind="primary" disabled={updates.busy !== null} onClick={() => void updates.install()}>
                {PLATFORM === "windows" ? "Download and install" : "Get the update"}
              </Button>
            ) : (
              <Button disabled={updates.busy !== null} onClick={() => void updates.check()}>
                {updates.blockedAsCurrent ? "Check again" : "Check now"}
              </Button>
            )}
          </Row>
          <Row label="Download page" hint="View release notes and installers on the Lumos website.">
            <Button onClick={updates.openSite}>Open</Button>
          </Row>
        </Group>
      </section>

      <section className="pf-card">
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
      </section>

      <section className="pf-card pf-card-quit">
        <Row label="Quit Lumos" hint="Closes this window and the desktop overlay.">
          <Button onClick={() => void invoke("quit_app").catch(() => {})}>Quit Lumos</Button>
        </Row>
      </section>
    </div>
  );
}
