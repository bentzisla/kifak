const encoder = new TextEncoder();

/** Lowercase hex SHA-256 of a string. Refresh tokens are stored only in this form. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** `byteLength` random bytes from the platform CSPRNG, as unpadded base64url. */
export function randomToken(byteLength = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Number of UTF-8 bytes of a string (what a D1 row actually stores for it). */
export const utf8Length = (s: string): number => encoder.encode(s).length;
