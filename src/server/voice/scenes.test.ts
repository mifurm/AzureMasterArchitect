// @vitest-environment node
import { describe, expect, it } from "vitest";
import { castFor, voiceById } from "../../shared/voice/catalogue.js";
import { chooseStyle } from "../../shared/voice/ssml.js";
import { sceneFor, voicedScenarioIds } from "../../shared/voice/scenes.js";
import type { SceneAnchor } from "../../shared/voice/types.js";
import { getScenario } from "../data/scenarios.js";

const linesOf = (scenarioId: string) => getScenario(scenarioId)?.steps.flatMap(step => step.transcript) ?? [];

describe("what each spoken call sounds like", () => {
  it.each(voicedScenarioIds)("%s: every sound is tied to a line the call has, and every voice exists", scenarioId => {
    const scenario = getScenario(scenarioId);
    expect(scenario, "the call exists").toBeDefined();
    const ids = new Set(linesOf(scenarioId).map(line => line.id));
    const anchored = (anchor: SceneAnchor) => "atSec" in anchor || ids.has(anchor.line);
    for (const channel of ["voice", "ecall"] as const) {
      const scene = sceneFor(scenarioId, channel);
      expect(scene).toBeDefined();
      for (const id of Object.keys(scene!.lines)) expect(ids.has(id), `direction for ${id}`).toBe(true);
      for (const event of scene!.events) {
        expect(anchored(event.when), `${event.type} anchor`).toBe(true);
        if (event.type === "bystander") expect(scene!.bystanders[event.phrase], `bystander ${event.phrase}`).toBeDefined();
      }
      for (const bystander of scene!.bystanders) expect(() => voiceById(bystander.voice)).not.toThrow();
      expect(scene!.caller.baseIntensity).toBeGreaterThanOrEqual(0);
      expect(scene!.caller.baseIntensity).toBeLessThanOrEqual(1);
    }
  });

  it.each(voicedScenarioIds)("%s: the operator and the caller are different voices, each in the language of the line", scenarioId => {
    const scene = sceneFor(scenarioId)!;
    for (const line of linesOf(scenarioId)) {
      const role = line.speaker === "Caller" ? "caller" : "operator";
      const voice = castFor(line.language, role, scene.caller.gender);
      expect(voice, `${line.id} has a voice`).toBeDefined();
      const other = castFor(line.language, role === "caller" ? "operator" : "caller", scene.caller.gender);
      expect(voice?.name).not.toBe(other?.name);
    }
  });

  it.each(voicedScenarioIds)("%s: a style asked for is one the caller's voice has, or the direction would be silently ignored", scenarioId => {
    const scene = sceneFor(scenarioId)!;
    for (const [id, direction] of Object.entries(scene.lines)) {
      if (!direction.style) continue;
      const line = linesOf(scenarioId).find(item => item.id === id)!;
      const voice = castFor(line.language, "caller", scene.caller.gender)!;
      expect(chooseStyle(voice, "caller", direction.intensity, direction.style), `${id} asks for ${direction.style}`).toBe(direction.style);
    }
  });

  it("has a scene for each language the calls are spoken in, and none for a written contact", () => {
    const languages = new Set(voicedScenarioIds.map(id => getScenario(id)?.language));
    expect([...languages].sort()).toEqual(["English", "Finnish", "Polish", "Russian", "Swedish", "Ukrainian"]);
    expect(voicedScenarioIds).not.toContain("en-non-urgent");
    expect(sceneFor("en-hidden-emergency")).toBeUndefined();
  });

  it("has a different place for an eCall: the car, not the room", () => {
    expect(sceneFor("sv-fall", "voice")?.environment).toBe("Home");
    expect(sceneFor("sv-fall", "ecall")?.environment).toBe("Vehicle");
    expect(sceneFor("sv-fall", "ecall")?.profile).toBe("vehicle");
    expect(sceneFor("fi-chest-pain", "ecall")?.environment).toBe("Home");
  });
});
