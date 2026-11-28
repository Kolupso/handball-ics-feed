import { describe, expect, it } from "vitest";
import { isValidToken } from "./auth.js";

describe("isValidToken", () => {
  it("accepts the right token", () => {
    expect(isValidToken("abc123", "abc123")).toBe(true);
  });

  it("rejects a wrong token, also one of a different length", () => {
    expect(isValidToken("abc124", "abc123")).toBe(false);
    expect(isValidToken("abc", "abc123")).toBe(false);
  });

  it("rejects a missing or empty token", () => {
    expect(isValidToken(undefined, "abc123")).toBe(false);
    expect(isValidToken("", "abc123")).toBe(false);
  });
});
