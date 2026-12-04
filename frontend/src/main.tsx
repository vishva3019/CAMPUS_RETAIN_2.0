import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyDomTheme, readStoredColorMode } from "./lib/theme";
import "./index.css";

applyDomTheme(readStoredColorMode(), "student");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
