/*
 * Names of the device's local stores (ADR 0007 §3). PURE.
 *
 * A device has ONE primary store (`arabic.db`, web prefix `arabic.`): it is where a guest plays and where the first
 * account that signs in claims the guest's progress. A SECOND account on the same device gets a store of its own
 * (`arabic.<storeKey>.db`, web prefix `arabic.<storeKey>.`) so neither sees the other's progress.
 *
 * A `StoreId` is `'primary'` or `'user:<storeKey>'`; it is what the device-level pointer (`activeStorePointer`) records.
 */

export type StoreId = 'primary' | `user:${string}`;
export const PRIMARY_STORE: StoreId = 'primary';

/** User ids are UUIDs (lower-case hex and hyphens): the key is the id itself. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The longest hex tail a key keeps for an id that is not a UUID (file and key names stay short). */
const MAX_FALLBACK_CODEPOINTS = 40;

/**
 * The part of a store's name that identifies the account: lower-case letters, digits and hyphens only (never a dot,
 * a slash or a space), at least 8 characters, so it can name neither a path nor a primary-store key. Not secret: it is
 * the user id that the backend already uses.
 *
 * An id that is not a UUID (the server never makes one) becomes `x-` plus the hex of its code points, so the name is
 * still safe (and at least 8 characters) and two different ids still get different keys.
 */
export function storeKeyOf(userId: string): string {
  if (UUID.test(userId)) return userId;
  const hex = Array.from(userId.slice(0, MAX_FALLBACK_CODEPOINTS * 2))
    .slice(0, MAX_FALLBACK_CODEPOINTS)
    .map((ch) => ch.codePointAt(0)!.toString(16).padStart(6, '0'))
    .join('');
  return `x-${hex || '000000'}`;
}

export const storeIdOf = (userId: string): StoreId => `user:${storeKeyOf(userId)}`;

/** The key of a `user:` store, or null for the primary store. */
export function storeKeyOfId(id: StoreId): string | null {
  return id === PRIMARY_STORE ? null : id.slice('user:'.length);
}

/** What the pointer holds back as a store id; anything unreadable is the primary store. */
export function parseStoreId(raw: string | null | undefined): StoreId {
  const text = raw?.trim();
  if (text && /^user:[0-9a-z-]{8,}$/.test(text)) return text as StoreId;
  return PRIMARY_STORE;
}
