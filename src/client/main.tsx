import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
// PT Sans is the face used by 112.fi; it is self-hosted and only downloaded by the themes that name it.
import "@fontsource/pt-sans/latin-400.css";
import "@fontsource/pt-sans/latin-700.css";
import "@fontsource/pt-sans/latin-ext-400.css";
import "@fontsource/pt-sans/latin-ext-700.css";
import "./themes.css";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
