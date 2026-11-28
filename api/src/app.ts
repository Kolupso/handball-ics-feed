import { createHash } from "node:crypto";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { isValidToken } from "./auth.js";
import type { MatchFilter } from "./db.js";
import { toIcs } from "./ics.js";
import type { Logger } from "./logger.js";
import type { Match } from "./match.js";
import { matchesQuerySchema } from "./query.js";

// How far back the calendar feed goes, so a match does not vanish from your calendar the moment it starts.
const CALENDAR_DAYS_BACK = 30;

// How long a calendar app may reuse its copy before asking again, in seconds.
// "private" means only the app itself may keep a copy, not a shared cache in between
// (like Cloudflare later on), because the feed is behind a secret token.
const CACHE_CONTROL = "private, max-age=300";

// The app does not import the database directly. It gets a function that loads matches.
// The real server passes the Supabase function; the tests pass a fake one.
export type LoadMatches = (filter: MatchFilter) => Promise<Match[]>;

// Everything the app needs from outside. server.ts builds this from your .env settings.
export type AppOptions = {
  loadMatches: LoadMatches;
  feedToken: string;
  uidDomain: string;
  logger: Logger;
};

// An ETag is a short fingerprint of a response. The calendar app sends it back next time
// ("If-None-Match"); if the fingerprint is the same, we answer 304 Not Modified with no body.
// DTSTAMP is "now" and changes on every request, so the fingerprint is taken from the
// calendar built with a fixed DTSTAMP. It changes only when the matches (or the format) change.
function calendarEtag(matches: Match[], uidDomain: string): string {
  const stable = toIcs(matches, { now: new Date(0), uidDomain });
  const hash = createHash("sha256").update(stable).digest("base64url").slice(0, 27);
  return `"${hash}"`; // ETags are written in double quotes
}

// Does the If-None-Match header contain our ETag? It can hold several, separated by commas,
// and some clients add "W/" (a "weak" ETag) in front.
function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  return ifNoneMatch.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag);
}

export function createApp({ loadMatches, feedToken, uidDomain, logger }: AppOptions) {
  const app = new Hono();

  // Middleware: runs around every request. Here it logs one line per request when it is done.
  // We log c.req.path, which is the URL WITHOUT the "?token=..." part, so the secret never ends up in a log.
  app.use(async (c, next) => {
    const started = performance.now();
    await next(); // run the route
    logger.info("request", {
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - started),
    });
  });

  // Middleware for the routes that return matches: no valid ?token=, no data.
  // /health stays open so Docker can check that the server runs.
  const requireToken = createMiddleware(async (c, next) => {
    if (!isValidToken(c.req.query("token"), feedToken)) {
      // 401 Unauthorized: you need to prove who you are (here: by knowing the token).
      return c.json({ error: "Missing or wrong token" }, 401);
    }
    await next();
  });
  app.use("/matches", requireToken);
  app.use("/calendar.ics", requireToken);

  // Is the server running? Useful for Docker and monitoring later.
  app.get("/health", (c) => {
    return c.json({ status: "ok" });
  });

  // Upcoming matches as JSON, optionally filtered with ?from= and ?team=
  app.get("/matches", async (c) => {
    const result = matchesQuerySchema.safeParse(c.req.query());

    if (!result.success) {
      // 400 Bad Request: the caller sent something we can't use. Tell them what.
      const problems = result.error.issues.map((issue) => ({
        param: issue.path.join("."),
        message: issue.message,
      }));
      return c.json({ error: "Invalid query parameters", problems }, 400);
    }

    const { from, team } = result.data;
    const matches = await loadMatches({
      // "2026-11-01" means from midnight UTC that day; without it, from right now.
      from: from ? new Date(`${from}T00:00:00Z`) : new Date(),
      team,
    });

    return c.json({ count: matches.length, matches });
  });

  // The calendar feed. Proton (or any calendar app) reads this URL.
  app.get("/calendar.ics", async (c) => {
    const now = new Date();
    const from = new Date(now.getTime() - CALENDAR_DAYS_BACK * 24 * 60 * 60 * 1000);
    const matches = await loadMatches({ from });

    const etag = calendarEtag(matches, uidDomain);
    const cacheHeaders = { ETag: etag, "Cache-Control": CACHE_CONTROL };

    // The caller already has this exact calendar: 304 Not Modified, no body to send.
    if (etagMatches(c.req.header("If-None-Match"), etag)) {
      return c.body(null, 304, cacheHeaders);
    }

    // c.body sends plain text; the headers tell the caller it is a calendar file.
    return c.body(toIcs(matches, { now, uidDomain }), 200, {
      ...cacheHeaders,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="handball.ics"',
    });
  });

  // Any URL we don't know: 404 Not Found, as JSON.
  app.notFound((c) => c.json({ error: "Not found" }, 404));

  // Anything that throws (e.g. Supabase is down): log the details, return 500 without them.
  app.onError((err, c) => {
    logger.error("unhandled error", { path: c.req.path, error: err.message, stack: err.stack });
    return c.json({ error: "Something went wrong" }, 500);
  });

  return app;
}
