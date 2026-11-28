import { describe, expect, it } from "vitest";
import { parseConfig } from "./config.js";

// A complete, valid set of settings. Each test changes one thing.
const valid = {
  SUPABASE_URL: "https://abc.supabase.co",
  SUPABASE_KEY: "some-key",
  UID_DOMAIN: "mydomain.dk",
  FEED_TOKEN: "a".repeat(43),
};

describe("parseConfig", () => {
  it("accepts valid settings and fills in defaults", () => {
    const config = parseConfig(valid);
    expect(config.PORT).toBe(3000);
    expect(config.SUPABASE_TABLE).toBe("matches");
  });

  it("turns PORT from text into a number", () => {
    expect(parseConfig({ ...valid, PORT: "8080" }).PORT).toBe(8080);
  });

  it("rejects a PORT that isn't a number", () => {
    expect(() => parseConfig({ ...valid, PORT: "abc" })).toThrow(/PORT/);
  });

  it("lists every missing setting at once", () => {
    expect(() => parseConfig({})).toThrow(/SUPABASE_URL[\s\S]*SUPABASE_KEY[\s\S]*UID_DOMAIN[\s\S]*FEED_TOKEN/);
  });

  it("rejects a short token", () => {
    expect(() => parseConfig({ ...valid, FEED_TOKEN: "secret" })).toThrow(/FEED_TOKEN/);
  });

  it("rejects a token with characters that break a URL", () => {
    expect(() => parseConfig({ ...valid, FEED_TOKEN: "a".repeat(40) + "&b=" })).toThrow(/FEED_TOKEN/);
  });

  it("rejects the example UID_DOMAIN", () => {
    expect(() => parseConfig({ ...valid, UID_DOMAIN: "handball.example.com" })).toThrow(/UID_DOMAIN/);
  });

  it("rejects a UID_DOMAIN with https:// in front", () => {
    expect(() => parseConfig({ ...valid, UID_DOMAIN: "https://mydomain.dk" })).toThrow(/UID_DOMAIN/);
  });
});
