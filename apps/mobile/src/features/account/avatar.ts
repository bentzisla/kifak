/** The pure parts of `PersonAvatar`. */

/** Number of tones the avatar rotates through (the three soft tones of the level map). */
export const TONE_COUNT = 3;

/** The first letter of the first word of the name (Hebrew or Latin), upper-cased; '?' when there is none. */
export function initialsOf(name: string): string {
  const first = Array.from(name.trim().split(/\s+/)[0] ?? '')[0];
  return first ? first.toLocaleUpperCase() : '?';
}

/** A stable tone for a user id (FNV-1a), so a person always gets the same colour. */
export function toneIndex(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return Math.abs(h) % TONE_COUNT;
}
