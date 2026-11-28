import type { Match } from "./match.js";

// Turns matches into an iCalendar (.ics) file, the format Proton Calendar subscribes to.
// The format is defined in RFC 5545. It is plain text: one "NAME:value" property per line.

// The calendar's name, shown in calendar apps that read it.
export const CALENDAR_NAME = "Handball matches";

// Used when a match has no ends_at: 60 minutes of play plus breaks and time-outs.
export const DEFAULT_DURATION_MINUTES = 90;

// iCalendar lines must end with CRLF (\r\n), not only \n.
const CRLF = "\r\n";

// 2026-11-15T17:00:00+00:00 -> 20261115T170000Z
// Always UTC (the Z at the end), so daylight saving time can never shift a match.
export function formatIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// In a text value, backslash, semicolon and comma have a special meaning,
// and a value must stay on one line. So: \ -> \\   ; -> \;   , -> \,   newline -> \n
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

// A line may be at most 75 bytes. Longer lines are "folded": cut, and the rest continues
// on the next line, which starts with a space. We count bytes, not letters, because
// æ, ø and å take 2 bytes each in UTF-8, and we never cut a letter in half.
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75; // the first line gets 75 bytes; later ones 74, since the space counts

  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
      limit = 74;
    }
    current += char;
    currentBytes += charBytes;
  }
  parts.push(current);

  return parts.join(CRLF + " ");
}

// The match link comes from the scraped website, so it is checked before it goes into the file.
// Only http and https links, and no control characters: a line break in the link could otherwise
// add lines of its own to the calendar (a fake event, an alarm). A link that fails is left out.
export function safeUrl(value: string): string | null {
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null; // not a complete link, e.g. "/event/123"
  }
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
}

// What toIcs needs besides the matches.
export type IcsOptions = {
  // The moment the file is made; written as DTSTAMP.
  now: Date;
  // Added after each match id to make the UID (123@yourdomain.com). A UID must be unique
  // worldwide and must NEVER change, otherwise calendars show the same match twice.
  // It comes from UID_DOMAIN in your .env file.
  uidDomain: string;
};

// One match -> the lines of one VEVENT.
function eventLines(match: Match, { now, uidDomain }: IcsOptions): string[] {
  const start = new Date(match.starts_at);
  const end = match.ends_at
    ? new Date(match.ends_at)
    : new Date(start.getTime() + DEFAULT_DURATION_MINUTES * 60 * 1000);

  const lines = [
    "BEGIN:VEVENT",
    `UID:${escapeText(match.id)}@${uidDomain}`,
    `DTSTAMP:${formatIcsDate(now)}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeText(match.title)}`,
  ];

  // Optional columns: only add the property when there is a value.
  if (match.location) lines.push(`LOCATION:${escapeText(match.location)}`);
  if (match.description) lines.push(`DESCRIPTION:${escapeText(match.description)}`);
  const url = match.url ? safeUrl(match.url) : null;
  if (url) lines.push(`URL:${url}`); // a URL is not text, so it is not escaped; safeUrl checked it instead
  if (match.last_seen_at) lines.push(`LAST-MODIFIED:${formatIcsDate(new Date(match.last_seen_at))}`);

  lines.push("END:VEVENT");
  return lines;
}

// All matches -> one complete .ics file.
// "now" is a parameter (instead of calling new Date() inside) so tests get the same output every time.
export function toIcs(matches: Match[], options: IcsOptions): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Rasp handball//Handball matches API//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(CALENDAR_NAME)}`,
    ...matches.flatMap((match) => eventLines(match, options)),
    "END:VCALENDAR",
  ];

  // Fold every line, end every line with CRLF (the last one too).
  return lines.map(foldLine).join(CRLF) + CRLF;
}
