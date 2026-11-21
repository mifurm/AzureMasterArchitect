import { actual2025 } from "../../../shared/ministry/core/baseline";
import type { LabMeta } from "../core/types";

export { InterpreterBridgeLab, type InterpreterBridgeLabProps } from "./InterpreterBridgeLab";

export const interpreterBridgeMeta: LabMeta = {
  id: "interpreter-bridge",
  title: "A language nobody on shift speaks",
  tagline: "For the callers served worst today, the AI bridges the minutes until the interpreter connects, so the operator can understand, locate and alarm sooner, with a human deciding.",
  kpi: `Alarm delay (hälytysviive) and interpreted-call handling (${actual2025.interpreted.calls.toLocaleString("en")} calls in ${actual2025.interpreted.languages} languages in 2025)`,
  chapter: 3,
  notes: {
    message: "Play the Ukrainian call. Within a few words the identifier decides, an interpreter is requested at once, and the operator reads the translation and the facts with their evidence while the caller is still on the line. Every question to the caller and the alarm wait for a click, and the interpreter still joins. Then pick Northern Sámi: the safe answer is no transcript at all and a human interpreter now, because Azure has no Sámi. The yearly figure is modelled minutes, not lives.",
    transition: "That is one capability, and the question every Ministry asks of it: how do we know it is right? Next we run the benchmark in front of you and then break it on purpose."
  }
};
