import { PLATFORM } from "./platform";

/** WebKitGTK often draws on the CPU, where every frame costs a full repaint. 30 a second still looks smooth. */
const MIN_FRAME_MS = PLATFORM === "linux" ? 1000 / 30 : 0;

/** Calls `draw` before each repaint until the returned function is called. */
export function everyFrame(draw: (now: number) => void): () => void {
  let raf = 0;
  let last = -Infinity;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    // Screens never tick at exact intervals, so accept a frame that is a little early.
    if (now - last < MIN_FRAME_MS - 4) return;
    last = now;
    draw(now);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

/** Sets a CSS variable, but only when it changed: even the same value makes the browser restyle everything inside. */
export function setFrameVar(el: HTMLElement | null, name: string, value: number) {
  const text = value.toFixed(3);
  if (el && el.style.getPropertyValue(name) !== text) el.style.setProperty(name, text);
}
