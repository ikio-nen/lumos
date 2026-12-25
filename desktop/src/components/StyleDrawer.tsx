// Horizontal visual Lyric Styles Picker Drawer anchored above the Stage Mode dock.
import { useId, type CSSProperties } from "react";
import { LYRIC_ALIGNS, STAGE_BACKDROPS, STYLES } from "../lib/options";
import type { AppSettings, LyricStyle } from "../types";
import { Swatch, type StyleId } from "./BacklitLyrics";
import { Button, Choice, Switch } from "./ui";

const BACKLIT_IDS = new Set<string>([
  "thread",
  "sing",
  "poster",
  "flash",
  "neon",
  "vinyl",
  "scroll",
  "cutout",
  "film",
  "drop",
]);

const PICKER_STYLES = STYLES.filter((s) => s.id !== "off");

function StyleThumb({ id }: { id: Exclude<LyricStyle, "off"> }) {
  if (BACKLIT_IDS.has(id)) {
    return (
      <div className="sd-thumb backlit-swatch" aria-hidden="true">
        <Swatch id={id as StyleId} />
      </div>
    );
  }
  switch (id) {
    case "thread":
      return (
        <div className="sd-thumb sd-t-thread" aria-hidden="true">
          <i className="b l" />
          <i className="b l short" />
          <i className="b r grad" />
          <i className="b r grad short" />
        </div>
      );
    case "sing":
      return (
        <div className="sd-thumb sd-t-sing" aria-hidden="true">
          <span className="sing-main">Glow tonight</span>
          <span className="sing-sub">waiting for the light</span>
        </div>
      );
    case "poster":
      return (
        <div className="sd-thumb sd-t-poster" aria-hidden="true">
          <span>
            <b>WE</b> <em>ARE</em>
          </span>
          <span>
            <em className="lit">AL</em>
            <b>IVE</b>
          </span>
        </div>
      );
    case "flash":
      return (
        <div className="sd-thumb sd-t-flash" aria-hidden="true">
          <strong>NOW</strong>
          <small>
            <i />
            <i className="on" />
            <i />
          </small>
        </div>
      );
    case "neon":
      return (
        <div className="sd-thumb sd-t-neon" aria-hidden="true">
          <span className="dim">stay</span>
          <span className="lit">bright</span>
        </div>
      );
    case "vinyl":
      return (
        <div className="sd-thumb sd-t-vinyl" aria-hidden="true">
          <span className="disc">
            <i />
          </span>
          <span className="lines">
            <b className="past" />
            <b className="now" />
            <b />
          </span>
        </div>
      );
    case "monolith":
      return (
        <div className="sd-thumb sd-t-monolith" aria-hidden="true">
          <i className="dim" />
          <i className="now" />
          <i />
          <i className="short" />
        </div>
      );
    case "constellation":
      return (
        <div className="sd-thumb sd-t-stars" aria-hidden="true">
          <svg viewBox="0 0 80 42">
            <polyline points="12,30 30,14 52,24 68,10" />
            <circle cx="12" cy="30" r="2.2" />
            <circle cx="30" cy="14" r="3.4" className="lit" />
            <circle cx="52" cy="24" r="2.4" />
            <circle cx="68" cy="10" r="2" />
          </svg>
        </div>
      );
    case "stack":
      return (
        <div className="sd-thumb sd-t-stack" aria-hidden="true">
          <i className="c1">keep</i>
          <i className="c2">falling</i>
          <i className="c3">slow</i>
        </div>
      );
    case "convo":
      return (
        <div className="sd-thumb sd-t-convo" aria-hidden="true">
          <span className="row l">
            <em className="av" />
            <i className="dm" />
          </span>
          <span className="row r">
            <i className="dm me" />
          </span>
        </div>
      );
  }
}

export function StyleDrawer({
  settings,
  patch,
  activeStyle,
  onSelectStyle,
  onClose,
}: {
  settings: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  activeStyle: LyricStyle;
  onSelectStyle: (style: LyricStyle) => void;
  onClose: () => void;
}) {
  const groupName = useId();
  const selected = settings.lyricStyle === "off" ? activeStyle : settings.lyricStyle;
  const sizeFill = { "--fill": `${((settings.lyricSize - 0.6) / (1.5 - 0.6)) * 100}%` } as CSSProperties;

  return (
    <section className="stage-popover stage-style-drawer" aria-label="Lyric styles">
      <div className="sd-head">
        <div className="sd-title">
          <h2>Lyric styles</h2>
          {settings.mixMode && (
            <span className="sd-mix-badge">
              Mix · {STYLES.find((s) => s.id === activeStyle)?.label ?? activeStyle}
            </span>
          )}
        </div>
        <Button kind="quiet" icon="close" aria-label="Close lyric styles" onClick={onClose} />
      </div>

      <div className="sd-strip" role="radiogroup" aria-label="Choose a lyric style">
        {PICKER_STYLES.map((s) => {
          const isSelected = selected === s.id;
          const isLiveMix = settings.mixMode && activeStyle === s.id && !isSelected;
          return (
            <label
              key={s.id}
              className={`sd-card${isSelected ? " is-active" : ""}${isLiveMix ? " is-mixing" : ""}`}
              title={s.hint}
            >
              <input
                type="radio"
                name={groupName}
                checked={isSelected}
                onChange={() => onSelectStyle(s.id)}
              />
              <StyleThumb id={s.id as Exclude<LyricStyle, "off">} />
              <span className="sd-label">{s.label}</span>
            </label>
          );
        })}
      </div>

      <div className="sd-controls">
        <div className="sd-mix-wrap">
          <Switch
            label="Mix: a new style every few lines"
            checked={settings.mixMode}
            onChange={(mixMode) => patch({ mixMode })}
          />
        </div>

        <div className="sd-control-group">
          <span className="sd-control-label">Backdrop</span>
          <Choice
            label="Stage backdrop"
            options={STAGE_BACKDROPS}
            value={settings.stageBackdropMode}
            onChange={(stageBackdropMode) => patch({ stageBackdropMode })}
          />
        </div>

        <label className="sd-size">
          <span className="sd-control-label">Size</span>
          <input
            type="range"
            min={0.6}
            max={1.5}
            step={0.05}
            value={settings.lyricSize}
            style={sizeFill}
            aria-label="Lyric size"
            aria-valuetext={`${Math.round(settings.lyricSize * 100)}%`}
            onChange={(e) => patch({ lyricSize: Number(e.target.value) })}
          />
          <output>{Math.round(settings.lyricSize * 100)}%</output>
        </label>

        <div className="sd-control-group">
          <span className="sd-control-label">Align</span>
          <Choice
            label="Lyric alignment"
            options={LYRIC_ALIGNS}
            value={settings.lyricAlign}
            onChange={(lyricAlign) => patch({ lyricAlign })}
          />
        </div>
      </div>
    </section>
  );
}
