import { z } from "zod";

// Every setting the API needs, read from environment variables (your .env file).
// Zod checks them all once, when the server starts. If something is missing or wrong,
// the server refuses to start and lists every problem, instead of failing later
// in the middle of a request.
export const configSchema = z.object({
  // The port the server listens on. Environment variables are always text, so coerce turns "3000" into 3000.
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  SUPABASE_URL: z.url({ error: "must be a URL like https://abc.supabase.co" }),
  SUPABASE_KEY: z.string({ error: "is missing" }).min(1, { error: "is missing" }),

  // The name of your Supabase table.
  SUPABASE_TABLE: z.string().min(1).default("matches"),

  // Added after each match id to make the calendar UID, e.g. 123@yourdomain.com.
  // It must NEVER change once Proton has the events, or every match shows up twice.
  UID_DOMAIN: z
    .string({ error: "is missing" })
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, { error: "must be a domain like yourdomain.com" })
    .refine((value) => value !== "handball.example.com", {
      error: "is still the example value; use the domain you used in Phase 3",
    }),

  // The secret that must be in the URL to read the matches: /calendar.ics?token=...
  // At least 32 characters, and only characters that are safe in a URL.
  FEED_TOKEN: z
    .string({ error: "is missing" })
    .min(32, { error: "must be at least 32 characters (see the guide for how to make one)" })
    .regex(/^[A-Za-z0-9_-]+$/, { error: "may only contain letters, digits, - and _" }),
});

// The TypeScript type comes from the schema, so the two can never disagree.
export type Config = z.infer<typeof configSchema>;

// Checks the environment and returns typed settings, or throws with a readable list of problems.
// "env" is a parameter (instead of reading process.env inside) so tests can pass in their own values.
export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid configuration. Check your .env file:\n${problems.join("\n")}`);
  }
  return result.data;
}
