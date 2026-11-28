import { z } from "zod";

// The query parameters GET /matches accepts, e.g. /matches?from=2026-11-01&team=Aarhus
// Zod checks the raw text from the URL and turns it into typed values.
export const matchesQuerySchema = z.object({
  // A calendar date like 2026-11-01. Leave it out to get matches from now on.
  from: z.iso.date({ error: "must be a date like 2026-11-01" }).optional(),

  // Part of a team name. Letters (also æ, ø, å), digits, spaces, dots, dashes and apostrophes only.
  team: z
    .string()
    .trim()
    .min(1, { error: "must not be empty" })
    .max(50, { error: "must be 50 characters or fewer" })
    .regex(/^[\p{L}\p{N} .'-]+$/u, { error: "may only contain letters, digits, spaces, dots, dashes and apostrophes" })
    .optional(),
});

// TypeScript type generated from the schema: { from?: string; team?: string }
export type MatchesQuery = z.infer<typeof matchesQuerySchema>;
