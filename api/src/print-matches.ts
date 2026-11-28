import { parseConfig } from "./config.js";
import { createDb } from "./db.js";
import { formatMatchTitle } from "./format.js";

const config = parseConfig(process.env);
const { getMatches } = createDb(config);

const matches = await getMatches({ from: new Date() });

if (matches.length === 0) {
  console.log("No upcoming matches found.");
} else {
  console.log(`${matches.length} upcoming matches:\n`);
  for (const match of matches) {
    console.log(formatMatchTitle(match));
  }
}
