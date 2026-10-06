import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH, InviteCode } from "@app/sync-protocol";

/**
 * An invite code: INVITE_CODE_LENGTH symbols of an unambiguous alphabet, from the platform CSPRNG. Rejection
 * sampling keeps every symbol equally likely (256 is not a multiple of the alphabet size, so a plain modulo would
 * favour the first few symbols).
 */
export function newInviteCode(): string {
  const size = INVITE_CODE_ALPHABET.length;
  const limit = 256 - (256 % size);
  let code = "";
  while (code.length < INVITE_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(INVITE_CODE_LENGTH * 2))) {
      if (byte < limit && code.length < INVITE_CODE_LENGTH) code += INVITE_CODE_ALPHABET[byte % size];
    }
  }
  return code;
}

/** The canonical (upper-case) code a path segment names, or null when it cannot be one (so no query is made for it). */
export function parseInviteCode(segment: string): string | null {
  // ASCII letters and digits only, before upper-casing: `toUpperCase` maps some other characters to ASCII ("ß" to "SS").
  if (!/^[A-Za-z0-9]+$/.test(segment)) return null;
  const upper = segment.toUpperCase();
  return InviteCode.safeParse(upper).success ? upper : null;
}
