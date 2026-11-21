import { describe, expect, it } from "vitest";
import { labs, moreLabs, storyLabs } from "./registry";

describe("showcase registry", () => {
  it("lists every lab once with presenter notes, a Ministry-facing tagline and a published KPI", () => {
    const ids = labs.map((entry) => entry.meta.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { meta } of labs) {
      expect(meta.title.length).toBeGreaterThan(3);
      expect(meta.tagline.length).toBeGreaterThan(30);
      expect(meta.kpi.length).toBeGreaterThan(3);
      expect(meta.notes.message.length).toBeGreaterThan(20);
      expect(meta.notes.transition.length).toBeGreaterThan(10);
    }
  });

  it("numbers the guided story contiguously from 1 so the chapter bar and the overview agree", () => {
    const story = storyLabs();
    const chapters = story.map((entry) => entry.meta.chapter as number);
    expect(chapters).toEqual([...chapters].sort((a, b) => a - b));
    expect(new Set(chapters).size).toBe(chapters.length);
    expect(chapters).toEqual(chapters.map((_, index) => index + 1));
    expect(story.length + moreLabs().length).toBe(labs.length);
  });
});
