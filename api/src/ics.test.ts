import { describe, expect, it } from "vitest";
import { escapeText, foldLine, formatIcsDate, safeUrl, toIcs } from "./ics.js";
import type { Match } from "./match.js";

const options = { now: new Date("2026-11-11T12:00:00Z"), uidDomain: "handball.test" };

const match: Match = {
  id: "123",
  title: "Team A vs Team B",
  starts_at: "2026-11-15T17:00:00+00:00",
  ends_at: "2026-11-15T18:30:00+00:00",
  location: "Sports Hall, Court 2",
  description: "Round 7\nBring the flag",
  url: "https://example.com/match/123",
  last_seen_at: "2026-11-10T08:00:00+00:00",
};

describe("formatIcsDate", () => {
  it("writes the time in UTC with a Z", () => {
    expect(formatIcsDate(new Date("2026-11-15T17:00:00+00:00"))).toBe("20261115T170000Z");
  });

  it("converts a Danish local time to UTC", () => {
    // 19:00 in Copenhagen in summer (UTC+2) is 17:00 UTC
    expect(formatIcsDate(new Date("2026-06-15T19:00:00+02:00"))).toBe("20260615T170000Z");
  });
});

describe("escapeText", () => {
  it("escapes commas, semicolons, backslashes and newlines", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });

  it("leaves normal text alone", () => {
    expect(escapeText("Århus vs Ødense")).toBe("Århus vs Ødense");
  });
});

describe("foldLine", () => {
  it("leaves short lines alone", () => {
    expect(foldLine("SUMMARY:short")).toBe("SUMMARY:short");
  });

  it("folds long lines to at most 75 bytes", () => {
    const folded = foldLine("DESCRIPTION:" + "x".repeat(200));
    const lines = folded.split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    // Unfolding (remove CRLF + space) gives the original line back.
    expect(folded.replace(/\r\n /g, "")).toBe("DESCRIPTION:" + "x".repeat(200));
  });

  it("never cuts æ, ø or å in half", () => {
    const line = "SUMMARY:" + "æøå".repeat(40);
    const folded = foldLine(line);
    for (const part of folded.split("\r\n")) {
      expect(part).not.toContain("�"); // the "broken character" symbol
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });
});

describe("safeUrl", () => {
  it("keeps normal web links", () => {
    expect(safeUrl("https://example.com/match/123")).toBe("https://example.com/match/123");
    expect(safeUrl("http://example.com/a")).toBe("http://example.com/a");
  });

  it("rejects links that are not http or https", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("file:///etc/passwd")).toBeNull();
  });

  it("rejects line breaks and other control characters", () => {
    expect(safeUrl("https://example.com/\r\nBEGIN:VALARM")).toBeNull();
    expect(safeUrl("https://example.com/\u0000")).toBeNull();
  });

  it("rejects text that is not a complete link", () => {
    expect(safeUrl("not a link")).toBeNull();
    expect(safeUrl("/event/123")).toBeNull();
  });
});

describe("toIcs", () => {
  it("builds a calendar with one event per match", () => {
    const ics = toIcs([match, { ...match, id: "456" }], options);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("maps every column to the right field", () => {
    const ics = toIcs([match], options);
    expect(ics).toContain("UID:123@handball.test\r\n");
    expect(ics).toContain("DTSTAMP:20261111T120000Z\r\n");
    expect(ics).toContain("DTSTART:20261115T170000Z\r\n");
    expect(ics).toContain("DTEND:20261115T183000Z\r\n");
    expect(ics).toContain("SUMMARY:Team A vs Team B\r\n");
    expect(ics).toContain("LOCATION:Sports Hall\\, Court 2\r\n");
    expect(ics).toContain("DESCRIPTION:Round 7\\nBring the flag\r\n");
    expect(ics).toContain("URL:https://example.com/match/123\r\n");
    expect(ics).toContain("LAST-MODIFIED:20261110T080000Z\r\n");
  });

  it("uses 90 minutes when ends_at is missing", () => {
    const ics = toIcs([{ ...match, ends_at: null }], options);
    expect(ics).toContain("DTEND:20261115T183000Z\r\n");
  });

  it("leaves out empty optional fields", () => {
    const ics = toIcs([{ ...match, location: null, description: null, url: null, last_seen_at: null }], options);
    expect(ics).not.toContain("LOCATION");
    expect(ics).not.toContain("DESCRIPTION");
    expect(ics).not.toContain("URL:");
    expect(ics).not.toContain("LAST-MODIFIED");
  });

  it("leaves out an unsafe link instead of letting it change the calendar", () => {
    const ics = toIcs([{ ...match, url: "https://example.com/\r\nBEGIN:VALARM" }], options);
    expect(ics).not.toContain("URL:");
    expect(ics).not.toContain("VALARM");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1); // the match itself is still there
  });

  it("uses CRLF line endings everywhere", () => {
    const ics = toIcs([match], options);
    // Every \n must have a \r right before it.
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("is still a valid calendar with no matches", () => {
    const ics = toIcs([], options);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});
