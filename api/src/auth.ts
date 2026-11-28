import { createHash, timingSafeEqual } from "node:crypto";

// Is the token from the URL the right one?
// A plain === stops at the first wrong character, so an attacker could in theory measure
// how long the check takes and guess the token one character at a time. timingSafeEqual
// always takes the same time. It needs two inputs of the same length, so we compare
// SHA-256 hashes of the tokens (always 32 bytes) instead of the tokens themselves.
export function isValidToken(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
