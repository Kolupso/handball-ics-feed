import { createClient } from "@supabase/supabase-js";
import type { Config } from "./config.js";
import type { Match } from "./match.js";

// What the caller can filter on. "team" is optional, hence the "?".
export type MatchFilter = {
  from: Date;
  team?: string;
};

// Connects to Supabase with the checked settings and returns the function that loads matches.
// Nothing happens when this file is imported; the connection is made only when createDb is called.
export function createDb(config: Config) {
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_KEY);

  // Matches that start at or after filter.from, earliest first.
  // If filter.team is set, only matches whose title contains it (ignoring upper/lower case).
  async function getMatches(filter: MatchFilter): Promise<Match[]> {
    let query = supabase
      .from(config.SUPABASE_TABLE)
      .select("id, title, starts_at, ends_at, location, description, url, last_seen_at")
      .gte("starts_at", filter.from.toISOString())
      .order("starts_at", { ascending: true });

    if (filter.team) {
      query = query.ilike("title", `%${filter.team}%`);
    }

    const { data, error } = await query.overrideTypes<Match[], { merge: false }>();

    if (error) {
      throw new Error(`Supabase error: ${error.message}`);
    }
    return data;
  }

  return { getMatches };
}
