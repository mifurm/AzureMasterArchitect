import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { CallAudio } from "./operator/voice/callAudio";
// PT Sans is the face used by 112.fi and by the Suomi and Summer themes. It is self-hosted, and it is also
// requested on the showcase overview under every theme, because the gallery previews are drawn in their own face.
import "@fontsource/pt-sans/latin-400.css";
import "@fontsource/pt-sans/latin-700.css";
import "@fontsource/pt-sans/latin-ext-400.css";
import "@fontsource/pt-sans/latin-ext-700.css";
import "./themes.css";
import "./styles.css";

// One audio element for the page, so that the browser's permission to play sound is given once.
const audio = new CallAudio();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App audio={audio} />
  </StrictMode>
);
