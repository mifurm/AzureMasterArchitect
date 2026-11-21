// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { failureModeById, failureModes, operationalPlaneInvariant } from "./failure-modes.js";

const architectureSource = readFileSync(new URL("../../../../PPT/112.md", import.meta.url), "utf8");

const section7Rows = (): [string, string][] => {
  const section = architectureSource.split("## 7. Resilience and failure behavior")[1].split("\n## ")[0];
  return section
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.startsWith("|---") && !line.startsWith("| Failure"))
    .map((line) => {
      const [failure, behaviour] = line.split("|").slice(1, 3).map((cell) => cell.trim());
      return [failure, behaviour];
    });
};

describe("failure table", () => {
  it("reproduces the six rows of PPT/112.md section 7 verbatim", () => {
    const rows = section7Rows();
    expect(rows).toHaveLength(6);
    expect(failureModes.map((mode) => [mode.failure, mode.safeBehaviour])).toEqual(rows);
  });

  it("gives every row a unique id, an audience and an operator-visible message", () => {
    expect(new Set(failureModes.map((mode) => mode.id)).size).toBe(failureModes.length);
    for (const mode of failureModes) {
      expect(mode.affected.length, mode.id).toBeGreaterThan(20);
      expect(mode.operatorMessage.length, mode.id).toBeGreaterThan(20);
    }
  });

  it("declares in every row that telephony, ERICA and dispatch are untouched", () => {
    expect(failureModes.every((mode) => mode.operationalPlaneImpact === "none")).toBe(true);
    expect(operationalPlaneInvariant.statement).toBe("Operational plane independent of AI plane");
    expect(operationalPlaneInvariant.operationalPlane).toEqual(["Telephony", "ERICA", "Dispatch"]);
  });

  it("ties the pipeline dependencies to their rows", () => {
    expect(failureModeById("asr-unavailable").dependency).toBe("asr");
    expect(failureModeById("translation-unavailable").dependency).toBe("translation");
    expect(failureModeById("erica-adapter-unavailable").dependency).toBe("erica-adapter");
    expect(failureModeById("output-unsupported").dependency).toBe("extraction");
    expect(failureModeById("hub-or-wan-unavailable").operatorMessage).toBe("AI unavailable — continue with ERICA and the caller.");
  });

  it("rejects an unknown row id", () => {
    expect(() => failureModeById("made-up" as never)).toThrow(RangeError);
  });
});
