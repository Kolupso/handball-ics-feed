// One row from the Supabase "matches" table.
// Columns that can be empty in the database are typed "string | null",
// so TypeScript forces us to handle the missing case.
export type Match = {
  id: string;
  title: string;
  starts_at: string; // timestamptz, arrives as an ISO string like "2026-11-15T17:00:00+00:00"
  ends_at: string | null;
  location: string | null;
  description: string | null;
  url: string | null;
  last_seen_at: string | null;
};
