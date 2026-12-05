import { describe, expect, it } from "vitest";
import { messages } from "../messages";
import { polishMessages } from "../messages-pl";
import { plainFailure } from "./failure";

describe("the reason a failed call is given in", () => {
  it("rewrites what the browser and a proxy say into plain language, in the catalogue's words", () => {
    for (const raw of ["Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"]) {
      expect(plainFailure(raw), raw).toBe("The server did not answer. Check that the API is running and the network is up.");
    }
    expect(plainFailure("Request failed with status 502")).toBe("The server could not handle the request right now.");
    expect(plainFailure("Request failed with status 404")).toBe("The server refused the request.");
    for (const text of [plainFailure("Failed to fetch"), plainFailure("Request failed with status 503"), plainFailure("Request failed with status 400")]) {
      expect(Object.hasOwn(messages, text), text).toBe(true);
      expect(Object.hasOwn(polishMessages, text), text).toBe(true);
    }
  });

  it("leaves what the server explained as it said it", () => {
    const explained = "Saved-call storage is temporarily unavailable. Nothing was saved. Try again shortly.";
    expect(plainFailure(explained)).toBe(explained);
    expect(plainFailure("Request failed.")).toBe("Request failed.");
  });
});
