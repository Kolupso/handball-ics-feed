import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, type LoadMatches } from "./app.js";
import type { MatchFilter } from "./db.js";
import { createLogger } from "./logger.js";
import type { Match } from "./match.js";

const TOKEN = "test-token-that-is-long-enough-1234567890";

const match: Match = {
  id: "123",
  title: "Team A vs Team B",
  starts_at: "2026-11-15T17:00:00+00:00",
  ends_at: null,
  location: "Sports Hall",
  description: null,
  url: null,
  last_seen_at: null,
};

// Builds an app for a test. The log lines are collected in a list instead of printed,
// so the test output stays clean and tests can look at what was logged.
function makeApp(loadMatches: LoadMatches) {
  const logLines: string[] = [];
  const app = createApp({
    loadMatches,
    feedToken: TOKEN,
    uidDomain: "handball.test",
    logger: createLogger((line) => logLines.push(line)),
  });
  return { app, logLines };
}

// A fake database: remembers which filter it was called with and returns one match.
function fakeDb(matches: Match[] = [match]) {
  const calls: MatchFilter[] = [];
  const { app, logLines } = makeApp(async (filter) => {
    calls.push(filter);
    return matches;
  });
  return { calls, app, logLines };
}

const failingDb = () =>
  makeApp(async () => {
    throw new Error("Supabase error: boom");
  });

describe("GET /health", () => {
  it("says ok, without a token", async () => {
    const { app } = fakeDb();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("the token", () => {
  for (const path of ["/matches", "/calendar.ics"]) {
    it(`is required for ${path}`, async () => {
      const { app, calls } = fakeDb();
      const res = await app.request(path);
      expect(res.status).toBe(401);
      expect(calls).toHaveLength(0); // the database was never asked
    });

    it(`must be the right one for ${path}`, async () => {
      const { app } = fakeDb();
      const res = await app.request(`${path}?token=wrong`);
      expect(res.status).toBe(401);
    });
  }

  it("never appears in the log", async () => {
    const { app, logLines } = fakeDb();
    await app.request(`/calendar.ics?token=${TOKEN}`);
    expect(logLines.join("\n")).not.toContain(TOKEN);
  });
});

describe("logging", () => {
  it("writes one JSON line per request", async () => {
    const { app, logLines } = fakeDb();
    await app.request("/health");
    expect(logLines).toHaveLength(1);
    const entry = JSON.parse(logLines[0]!);
    expect(entry).toMatchObject({ level: "info", msg: "request", method: "GET", path: "/health", status: 200 });
    expect(typeof entry.ms).toBe("number");
  });

  it("logs the error behind a 500", async () => {
    const { app, logLines } = failingDb();
    await app.request(`/matches?token=${TOKEN}`);
    const entries = logLines.map((line) => JSON.parse(line));
    expect(entries).toContainEqual(expect.objectContaining({ level: "error", error: "Supabase error: boom" }));
  });
});

describe("GET /matches", () => {
  it("returns the matches from the database", async () => {
    const { app } = fakeDb();
    const res = await app.request(`/matches?token=${TOKEN}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 1, matches: [match] });
  });

  it("passes from and team on to the database", async () => {
    const { app, calls } = fakeDb();
    await app.request(`/matches?token=${TOKEN}&from=2026-11-01&team=%20Aarhus%20`);
    expect(calls[0]).toEqual({ from: new Date("2026-11-01T00:00:00Z"), team: "Aarhus" });
  });

  it("rejects a date that isn't a date", async () => {
    const { app, calls } = fakeDb();
    const res = await app.request(`/matches?token=${TOKEN}&from=tomorrow`);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.problems[0].param).toBe("from");
    expect(calls).toHaveLength(0);
  });

  it("rejects an impossible date", async () => {
    const { app } = fakeDb();
    const res = await app.request(`/matches?token=${TOKEN}&from=2026-02-30`);
    expect(res.status).toBe(400);
  });

  it("rejects a team with odd characters", async () => {
    const { app } = fakeDb();
    const res = await app.request(`/matches?token=${TOKEN}&team=%25`);
    expect(res.status).toBe(400);
  });

  it("returns 500 when the database fails", async () => {
    const { app } = failingDb();
    const res = await app.request(`/matches?token=${TOKEN}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong" });
  });
});

describe("GET /calendar.ics", () => {
  afterEach(() => {
    vi.useRealTimers(); // put the real clock back after each test
  });

  it("returns the matches as a calendar file", async () => {
    const { app } = fakeDb();
    const res = await app.request(`/calendar.ics?token=${TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("SUMMARY:Team A vs Team B");
    expect(body).toContain("UID:123@handball.test");
  });

  it("asks the database for matches from 30 days ago", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-11T12:00:00Z")); // pretend "now" is this moment
    const { app, calls } = fakeDb();
    await app.request(`/calendar.ics?token=${TOKEN}`);
    expect(calls[0]).toEqual({ from: new Date("2026-10-12T12:00:00Z") });
  });

  it("sends caching headers", async () => {
    const { app } = fakeDb();
    const res = await app.request(`/calendar.ics?token=${TOKEN}`);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(res.headers.get("ETag")).toMatch(/^"[A-Za-z0-9_-]+"$/);
  });

  it("keeps the same ETag over time when the matches don't change", async () => {
    vi.useFakeTimers();
    const { app } = fakeDb();
    vi.setSystemTime(new Date("2026-11-11T12:00:00Z"));
    const first = await app.request(`/calendar.ics?token=${TOKEN}`);
    vi.setSystemTime(new Date("2026-11-11T15:00:00Z")); // three hours later: DTSTAMP differs
    const second = await app.request(`/calendar.ics?token=${TOKEN}`);
    expect(second.headers.get("ETag")).toBe(first.headers.get("ETag"));
  });

  it("changes the ETag when a match changes", async () => {
    const before = await fakeDb([match]).app.request(`/calendar.ics?token=${TOKEN}`);
    const moved = { ...match, starts_at: "2026-11-15T18:00:00+00:00" };
    const after = await fakeDb([moved]).app.request(`/calendar.ics?token=${TOKEN}`);
    expect(after.headers.get("ETag")).not.toBe(before.headers.get("ETag"));
  });

  it("answers 304 with no body when the caller already has this version", async () => {
    const { app } = fakeDb();
    const first = await app.request(`/calendar.ics?token=${TOKEN}`);
    const etag = first.headers.get("ETag")!;
    const second = await app.request(`/calendar.ics?token=${TOKEN}`, { headers: { "If-None-Match": etag } });
    expect(second.status).toBe(304);
    expect(await second.text()).toBe("");
    expect(second.headers.get("ETag")).toBe(etag);
  });

  it("also understands a weak ETag in a list", async () => {
    const { app } = fakeDb();
    const etag = (await app.request(`/calendar.ics?token=${TOKEN}`)).headers.get("ETag")!;
    const res = await app.request(`/calendar.ics?token=${TOKEN}`, {
      headers: { "If-None-Match": `"old", W/${etag}` },
    });
    expect(res.status).toBe(304);
  });

  it("sends the full calendar when the caller's version is old", async () => {
    const { app } = fakeDb();
    const res = await app.request(`/calendar.ics?token=${TOKEN}`, { headers: { "If-None-Match": '"old"' } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("BEGIN:VCALENDAR");
  });

  it("returns 500 when the database fails", async () => {
    const { app } = failingDb();
    const res = await app.request(`/calendar.ics?token=${TOKEN}`);
    expect(res.status).toBe(500);
  });
});

describe("unknown URLs", () => {
  it("return 404", async () => {
    const { app } = fakeDb();
    const res = await app.request("/nope");
    expect(res.status).toBe(404);
  });
});
