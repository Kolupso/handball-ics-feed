// A tiny structured logger. "Structured" means every log line is one JSON object
// instead of a free-text sentence, for example:
//   {"time":"2026-11-11T20:15:00.000Z","level":"info","msg":"request","method":"GET","path":"/health","status":200,"ms":3}
// Tools like "docker logs ... | grep" or a log viewer can then filter on fields such as status.
// (Bigger projects use a library like pino for this; the idea is the same.)

export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;
export type Logger = Record<LogLevel, (msg: string, fields?: LogFields) => void>;

// "write" decides where lines go. The real server prints them; tests collect them in a list.
export function createLogger(write: (line: string) => void = console.log): Logger {
  const log = (level: LogLevel) => (msg: string, fields: LogFields = {}) => {
    write(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields }));
  };
  return { info: log("info"), warn: log("warn"), error: log("error") };
}
