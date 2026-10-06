/**
 * UUIDv7 (RFC 9562): 48-bit Unix ms timestamp, then random bits. Used for auth-session ids (event ids come from clients).
 * NOT for user ids since F11: ids are shown to other users and a v7 id says when the account was made, so new accounts get
 * `crypto.randomUUID()` (v4). Users made before that keep their v7 ids; everything that takes a user id accepts any version.
 */
export function uuidv7(nowMs: number = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[0] = Math.floor(nowMs / 2 ** 40) & 0xff;
  b[1] = Math.floor(nowMs / 2 ** 32) & 0xff;
  b[2] = (nowMs >>> 24) & 0xff; // `>>>` keeps the low 32 bits of the millisecond count
  b[3] = (nowMs >>> 16) & 0xff;
  b[4] = (nowMs >>> 8) & 0xff;
  b[5] = nowMs & 0xff;
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x70; // version 7
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80; // variant 10
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
