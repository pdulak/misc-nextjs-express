import crypto from "crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
// Largest multiple of 62 below 256 - bytes above it are rejected to avoid modulo bias
const MAX_UNBIASED_BYTE = 248;

export const PUBLIC_ID_LENGTH = 16;
export const PUBLIC_ID_PATTERN = /^[A-Za-z0-9]{16}$/;

/** Random, non-sequential alphanumeric identifier used in public URLs. */
export function generatePublicId(length = PUBLIC_ID_LENGTH): string {
  let out = "";
  while (out.length < length) {
    for (const byte of crypto.randomBytes(length * 2)) {
      if (byte >= MAX_UNBIASED_BYTE) continue;
      out += ALPHABET[byte % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}
