import { describe, expect, it } from "vitest";
import { parseEventsBatch } from "./event-parser";

describe("parseEventsBatch", () => {
  it("keeps valid events and reports malformed ones by index", () => {
    const { parsed, errors } = parseEventsBatch([
      { topics: ["session_created"], data: { sessionId: "1", player: "G" } },
      null,
      { topics: ["guess_submitted"], data: { sessionId: "1" } },
    ]);
    expect(parsed).toHaveLength(1);
    expect(errors.map((e) => e.index)).toEqual([1, 2]);
  });
});
