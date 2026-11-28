import { describe, expect, it } from "vitest";
import { formatMatchTitle } from "./format.js";
import type { Match } from "./match.js";

const baseMatch: Match = {
  id: "123",
  title: "Team A vs Team B",
  starts_at: "2026-11-15T17:00:00+00:00",
  ends_at: null,
  location: "Sports Hall",
  description: null,
  url: null,
  last_seen_at: null,
};

describe("formatMatchTitle", () => {
  it("shows the local kickoff time, title and location", () => {
    expect(formatMatchTitle(baseMatch)).toBe("Sun 15 Nov, 18:00  Team A vs Team B (Sports Hall)");
  });

  it("leaves out the location when it is missing", () => {
    const match = { ...baseMatch, location: null };
    expect(formatMatchTitle(match)).toBe("Sun 15 Nov, 18:00  Team A vs Team B");
  });
});
