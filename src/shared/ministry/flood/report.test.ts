// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { archetypeProfiles, defaultGenuine, defaultOperations, describeAssumptions } from "./profiles.js";
import { blockOf, falseTrips, reportBlocks, withBlock } from "./report.js";

const documentation = readFileSync(new URL("../../../../docs/rogue-call-flood.md", import.meta.url), "utf8");

describe("the figures of the documentation that the model writes (RF-50)", () => {
  // Each block is the table the model gives now, or the document and the model disagree and one of them is wrong:
  // `npm run flood:report -- --write` writes the document from the model.
  for (const [name, render] of Object.entries(reportBlocks)) {
    it(`${name}: the document holds what the model gives now`, () => {
      const held = blockOf(documentation, name);
      expect(held, `docs/rogue-call-flood.md has no block "${name}"`).toBeDefined();
      expect(held, `the block "${name}" of docs/rogue-call-flood.md differs from the model: run npm run flood:report -- --write`).toBe(render());
    }, 180_000);
  }

  it("has every block once, with its markers in the order a reader finds them", () => {
    for (const name of Object.keys(reportBlocks)) {
      expect(documentation.split(`<!-- report:${name} -->`).length - 1, name).toBe(1);
      expect(documentation.split(`<!-- /report:${name} -->`).length - 1, name).toBe(1);
    }
  });

  it("says in the reason of the overload rule how often it is declared on a day without a flood, as the model gives it", () => {
    const row = describeAssumptions(defaultGenuine, archetypeProfiles, defaultOperations).find((item) => item.label === "Overload noticed")!;
    const ordinary = falseTrips("ordinary day", 1);
    const midsummer = falseTrips("Midsummer baseline", 1);
    expect(row.note.why).toContain(`on ${ordinary.tripped} of 200 ordinary days and on ${midsummer.tripped} of 200 Midsummer-baseline days`);
  }, 120_000);

  it("reads a block between its markers, writes one back, and says when there is none", () => {
    const text = "before\n<!-- report:a -->\none\n<!-- /report:a -->\nafter";
    expect(blockOf(text, "a")).toBe("one");
    expect(blockOf(text, "b")).toBeUndefined();
    expect(withBlock(text, "a", "two")).toBe("before\n<!-- report:a -->\ntwo\n<!-- /report:a -->\nafter");
    expect(blockOf(withBlock(text, "a", "two\nlines"), "a")).toBe("two\nlines");
    expect(() => withBlock(text, "b", "x")).toThrow(/no block "b"/);
  });
});
