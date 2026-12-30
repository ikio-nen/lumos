// The one set of controls used by the Controls window and full-screen lyrics.
import { useId, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import type { Option } from "../lib/options";

const ICONS = {
  lyrics: <path d="M4 6h16M4 12h11M4 18h7" />,
  glow: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.2 1.2M17.9 17.9l1.2 1.2M19.1 4.9l-1.2 1.2M6.1 17.9l-1.2 1.2" />
    </>
  ),
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  song: (
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <circle cx="16" cy="7" r="2.5" />
      <circle cx="8" cy="17" r="2.5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  help: (
    <>
      <path d="M9 9a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8v.5" />
      <path d="M12 17.5v.1" />
    </>
  ),
  pin: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />,
  prev: <path fill="currentColor" stroke="none" d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />,
  next: <path fill="currentColor" stroke="none" d="M6 18l8.5-6L6 6zM16 6h2v12h-2z" />,
  play: <path fill="currentColor" stroke="none" d="M8 5v14l11-7z" />,
  pause: <path fill="currentColor" stroke="none" d="M6 5h4v14H6zm8 0h4v14h-4z" />,
  exit: (
    <>
      <path d="M10 17l-5-5 5-5" />
      <path d="M5 12h11" />
      <path d="M16 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 7.6-1.7" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.2 6.2 0 0 0 10.5 10.5z" />,
  columns: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M12 5v14" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M21 15l-5-5L5 20" />
    </>
  ),
  shrink: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
};
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, filled }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

export function Button({
  kind = "plain",
  icon,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "plain" | "primary" | "quiet"; icon?: IconName }) {
  return (
    <button type="button" {...rest} className={`ui-button is-${kind}${children ? "" : " is-icon"} ${className}`}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function Group({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="ui-group">
      <header>
        <div>
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="ui-row">
      <div className="ui-label">
        {label}
        {hint && <small>{hint}</small>}
      </div>
      <div className="ui-row-end">{children}</div>
    </div>
  );
}

export function Switch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="ui-row is-switch">
      <span className="ui-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Slider({
  label,
  hint,
  value,
  min,
  max,
  step,
  text,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const fill = { "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <label className="ui-row">
      <span className="ui-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="ui-row-end">
        <input
          type="range"
          style={fill}
          {...{ min, max, step, value, disabled }}
          aria-valuetext={text}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <output>{text}</output>
      </span>
    </label>
  );
}

/** Pick one. Real radio buttons underneath, so arrow keys and screen readers work. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  look = "pills",
  render,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (next: T) => void;
  look?: "pills" | "tiles" | "tiles is-wide" | "grid";
  render?: (option: Option<T>) => ReactNode;
}) {
  const name = useId();
  return (
    <div className={`ui-choice is-${look}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.id} title={look === "grid" ? o.label : undefined}>
          <input
            type="radio"
            name={name}
            checked={value === o.id}
            onChange={() => onChange(o.id)}
            aria-label={look === "grid" ? o.label : undefined}
          />
          {render?.(o)}
          {look !== "grid" && (
            <span>
              {o.label}
              {o.hint && <small>{o.hint}</small>}
            </span>
          )}
        </label>
      ))}
    </div>
  );
}

export function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <label className="ui-color">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      {label}
    </label>
  );
}
