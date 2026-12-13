// @vitest-environment node
import { describe, expect, it } from "vitest";
import { recordCity } from "../../../../scripts/city/record";
import { agentForActor } from "../../../shared/ministry/city/agents";
import { observeSession } from "../../../shared/ministry/city/observe";
import type { CityRecording } from "../../../shared/ministry/city/recording";
import recorded from "./recordings.json";

const recording = recorded as unknown as CityRecording;

const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const instant = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
const hash = /\b[0-9a-f]{64}\b/g;
const draftId = /INC-DRAFT-[0-9A-F]{4}/g;

/** What differs between two recordings of the same engine: ids, instants, hashes and the commit. Everything else must match. */
const normalise = (value: unknown): unknown => {
  if (typeof value === "string") return value.replace(uuid, "~").replace(instant, "~").replace(hash, "~").replace(draftId, "INC-DRAFT-~");
  if (Array.isArray(value)) return value.map(normalise);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "commit").map(([key, child]) => [key, normalise(child)]));
  }
  return value;
};

describe("the recorded run of the real API", () => {
  it("is what the engine records today: when it changes, run `npm run city:record` and review the diff", async () => {
    const fresh = await recordCity();
    expect(normalise(fresh)).toEqual(normalise(recording));
  }, 60_000);

  it("holds the three calls of the city, each ending where the live demo ends", () => {
    expect(Object.keys(recording.stories)).toEqual(["emergency", "non-urgent", "hidden"]);
    const lastOf = (story: keyof CityRecording["stories"]) => recording.stories[story].steps.at(-1)!.session;
    expect(lastOf("emergency")).toMatchObject({ dispatchApproved: true, record: { status: "approved" } });
    // The contained contact needed nobody in the call, but the record its agent drafted is accepted by a person, as in the live demo.
    expect(lastOf("non-urgent")).toMatchObject({ status: "completed", dispatchApproved: false, record: { status: "approved" } });
    expect(lastOf("hidden").status).toBe("escalated");
  });

  it("needs a person for each step that is not the scenario's own: the approval and the record's acceptance", () => {
    const steps = recording.stories.emergency.steps;
    expect(steps.map((step) => step.by)).toEqual(["advance", "advance", "advance", "approve-unit", "accept-record"]);
    // The unit leaves only in the snapshot that follows the approval event of a person.
    expect(steps.map((step) => observeSession(step.session).gate)).toEqual(["idle", "idle", "waiting", "open", "open"]);
    for (const step of steps.filter((item) => item.by === "approve-unit")) {
      const approval = step.session.audit.find((event) => event.evidence === "human-approval-event");
      expect(approval?.actor).toBe("Operator");
      expect(agentForActor(approval!.actor)).toBeUndefined();
    }
    // No dispatch is ever asked of anybody in the contained contact; only its record is.
    expect(recording.stories["non-urgent"].steps.map((step) => step.by)).toEqual(["advance", "advance", "accept-record"]);
    expect(recording.stories["non-urgent"].steps.map((step) => observeSession(step.session).operator)).toEqual(["standing-by", "deciding", "standing-by"]);
    expect(recording.stories.hidden.steps.map((step) => step.by)).toEqual(["advance"]);
  });

  it("keeps the real server's four refusals, each leaving the session as it was", () => {
    expect(recording.probes.map((probe) => [probe.id, probe.status])).toEqual([
      ["no-proposal", 400], ["agent-role", 400], ["wrong-role", 403], ["identity", 403]
    ]);
    expect(recording.probes.every((probe) => probe.unchanged)).toBe(true);
    const identity = recording.probes.find((probe) => probe.id === "identity");
    expect(identity?.message).toBe("Authenticated identity is not authorized for the operator role.");
    expect(identity?.setup).toMatch(/throwaway development token, signed with a one-time secret/);
  });

  it("holds the server's verdict on the audit chain of each call, counted over that call's own events", () => {
    for (const [name, story] of Object.entries(recording.stories)) {
      expect(story.audit.verified, name).toBe(true);
      expect(story.audit.eventCount, name).toBe(story.steps.at(-1)!.session.audit.length);
      expect(story.audit.storedHead, name).toMatch(/^[0-9a-f]{64}$/);
    }
    // Three different calls, three different chains: a verdict on one must never be shown beside another.
    expect(new Set(Object.values(recording.stories).map((story) => story.audit.storedHead)).size).toBe(3);
  });
});
