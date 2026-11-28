import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { parseConfig } from "./config.js";
import { createDb } from "./db.js";
import { createLogger } from "./logger.js";

const logger = createLogger();

// Check the settings first. If they are wrong, say why and stop with exit code 1
// (the code Docker and other tools read as "this failed").
let config;
try {
  config = parseConfig(process.env);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const db = createDb(config);
const app = createApp({
  loadMatches: db.getMatches,
  feedToken: config.FEED_TOKEN,
  uidDomain: config.UID_DOMAIN,
  logger,
});

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  logger.info("server started", { port: info.port, url: `http://localhost:${info.port}` });
});

// "docker compose down" and "docker stop" send the signal SIGTERM and wait up to 10 seconds.
// Inside a container, Node is process number 1, and Linux does not stop process 1 on SIGTERM
// unless it asks to. So we listen for it: stop taking new requests, let running ones finish, exit.
// (Ctrl+C in a terminal sends SIGINT, which we handle the same way.)
function shutdown(signal: string) {
  logger.info("shutting down", { signal });
  server.close(() => process.exit(0));
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
