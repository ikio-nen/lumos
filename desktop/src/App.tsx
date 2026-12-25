import { getCurrentWindow } from "@tauri-apps/api/window";
import { ControlsView } from "./views/Controls";
import { OverlayView } from "./views/Overlay";

function windowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "controls"; // plain browser during development
  }
}

const label = windowLabel();

export default function App() {
  return label === "overlay" ? <OverlayView /> : <ControlsView />;
}
