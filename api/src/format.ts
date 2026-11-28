import type { Match } from "./match.js";

// The time zone used when showing kickoff times to a person.
export const TIME_ZONE = "Europe/Copenhagen";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

// Example: "Sat 15 Nov, 18:00  Team A vs Team B (Sports Hall)"
export function formatMatchTitle(match: Match): string {
  const when = dateFormat.format(new Date(match.starts_at));
  const where = match.location ? ` (${match.location})` : "";
  return `${when}  ${match.title}${where}`;
}
