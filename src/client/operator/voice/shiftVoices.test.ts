import { describe, expect, it } from "vitest";
import { voicedScenarioIds } from "../../../shared/voice/scenes";
import { hasVoice } from "../shift/audioPort";
import { shiftTemplates } from "../shift/model";

describe("which of the shift's contacts are spoken", () => {
  it("speaks every contact that rings and none that is written, so a call never ends up silent by accident", () => {
    for (const template of shiftTemplates) {
      expect(voicedScenarioIds.includes(template.scenarioId), `${template.scenarioId} (${template.channel})`).toBe(hasVoice(template));
    }
  });
});
