/*
 * Event and device ids: lowercase UUIDv7 (RFC 9562), as `@app/sync-protocol`'s `EventId` requires.
 * 48 bits of Unix milliseconds, then 12 + 62 random bits, so ids sort by creation time and two devices
 * never mint the same one. Ids from one generator are strictly increasing, even inside the same millisecond.
 *
 * App layer: it reads the clock. `packages/core` never mints ids.
 */

/** `n` random bytes. Injectable so tests are deterministic. */
export type RandomBytes = (n: number) => Uint8Array;

/** Random bytes per id: 8 for `rand_b` (62 bits, whole bytes), plus 2 that seed the `rand_a` counter. */
const RANDOM_BYTES = 10;
/** `rand_a` is a 12-bit counter within one millisecond. */
const COUNTER_MAX = 0xfff;

const HEX: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

/** Packs a millisecond timestamp, a 12-bit counter (`rand_a`) and the first 8 of `random` (`rand_b`) into a UUIDv7 string. */
export function formatUuidV7(unixMs: number, counter: number, random: Uint8Array): string {
  if (!Number.isSafeInteger(unixMs) || unixMs < 0 || unixMs >= 2 ** 48) throw new RangeError(`UUIDv7 timestamp out of range: ${unixMs}`);
  const b = new Uint8Array(16);
  // 48-bit big-endian milliseconds (division, not `>>`: JS bit operators are 32-bit).
  let t = unixMs;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = 0x70 | ((counter >> 8) & 0x0f); // version 7 + the high 4 bits of rand_a
  b[7] = counter & 0xff;
  b[8] = 0x80 | (random[0]! & 0x3f); // variant 10 + the high 6 bits of rand_b
  for (let i = 0; i < 7; i++) b[9 + i] = random[1 + i]!;
  const h = Array.from(b, (x) => HEX[x]!).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * A generator of strictly increasing UUIDv7 ids (RFC 9562 §6.2, method 1): within one millisecond (or after the clock
 * moved backwards) the 12-bit `rand_a` counts up from a random start; if it overflows, the millisecond is advanced.
 */
export function createIdGenerator(random: RandomBytes, clock: () => number = Date.now): () => string {
  let lastMs = -1;
  let counter = 0;
  return () => {
    const bytes = random(RANDOM_BYTES);
    const now = clock();
    if (now > lastMs) {
      lastMs = now;
      // Random start with the top bit clear, so a burst in one millisecond has 2048 ids of headroom.
      counter = ((bytes[8]! << 8) | bytes[9]!) & 0x7ff;
    } else if (counter < COUNTER_MAX) {
      counter += 1;
    } else {
      lastMs += 1;
      counter = 0;
    }
    return formatUuidV7(lastMs, counter, bytes);
  };
}

/** 15 random bytes out of a version-4 UUID string: its 30 hex digits other than the version and variant digits. */
export function randomBytesFromUuidV4(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error('not a UUID');
  const digits = hex.slice(0, 12) + hex.slice(13, 16) + hex.slice(17); // drop the version (12) and variant (16) digits
  return Uint8Array.from({ length: 15 }, (_, i) => Number.parseInt(digits.slice(i * 2, i * 2 + 2), 16));
}

type RuntimeGlobals = {
  crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array };
  /** Installed on iOS/Android by expo-modules-core: `uuidv4()` is backed by the OS's secure random source. */
  expo?: { uuidv4?: () => string };
};

/**
 * Best random source this runtime offers, in order:
 *  1. Web Crypto `getRandomValues` (browsers, Node, and React Native when the build provides it);
 *  2. Expo's native `uuidv4()` (React Native without Web Crypto; expo-modules-core installs it, so no new dependency);
 *  3. `Math.random`, only if neither exists. Ids need to be unique, not unguessable, and the 12 + 62 random bits plus
 *     the millisecond clock keep a collision practically impossible even then.
 */
export function platformRandomBytes(n: number): Uint8Array {
  const g = globalThis as unknown as RuntimeGlobals;
  try {
    if (typeof g.crypto?.getRandomValues === 'function') return g.crypto.getRandomValues(new Uint8Array(n));
  } catch {
    /* a stub that throws: try the next source */
  }
  const out = new Uint8Array(n);
  try {
    const uuidv4 = g.expo?.uuidv4;
    if (typeof uuidv4 === 'function') {
      for (let filled = 0; filled < n; ) {
        const chunk = randomBytesFromUuidV4(uuidv4());
        const take = Math.min(chunk.length, n - filled);
        out.set(chunk.subarray(0, take), filled);
        filled += take;
      }
      return out;
    }
  } catch {
    /* fall through to Math.random */
  }
  for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

const generator = createIdGenerator(platformRandomBytes);

/** A new lowercase UUIDv7: event ids and the device id. */
export function newId(): string {
  return generator();
}
