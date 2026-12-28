import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { PLATFORM } from "./lib/platform";
import "./styles.css";
import "./backlit-lyrics.css";
import "./controls.css";

document.documentElement.dataset.platform = PLATFORM; // for the lighter Linux styles

// A file dropped beside the drop area must not replace the app with that file.
for (const type of ["dragover", "drop"] as const) {
  window.addEventListener(type, (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
