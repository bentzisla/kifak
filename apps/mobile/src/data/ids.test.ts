import { randomBytes, randomUUID } from 'node:crypto';

import { EventId } from '@app/sync-protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createIdGenerator, formatUuidV7, newId, platformRandomBytes, randomBytesFromUuidV4 } from './ids';

const fixedRandom = (byte: number) => (n: number) => new Uint8Array(n).fill(byte);
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

describe('formatUuidV7', () => {
  it('lays out timestamp, version, counter and variant as RFC 9562 says', () => {
    const ms = Date.UTC(2026, 9, 5, 8, 30);
    const id = formatUuidV7(ms, 0xabc, Uint8Array.from([0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9]));

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7abc-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(Number.parseInt(id.replace(/-/g, '').slice(0, 12), 16)).toBe(ms);
    expect(id.slice(19)).toBe('bf01-02030405060' + '7'); // variant 10 + the low 6 bits of 0xff = 0xbf, then bytes 1..7 of `random`
  });

  it('rejects a timestamp that does not fit 48 bits', () => {
    expect(() => formatUuidV7(-1, 0, new Uint8Array(10))).toThrow(RangeError);
    expect(() => formatUuidV7(2 ** 48, 0, new Uint8Array(10))).toThrow(RangeError);
    expect(() => formatUuidV7(1.5, 0, new Uint8Array(10))).toThrow(RangeError);
  });
});

describe('createIdGenerator', () => {
  it('mints ids that the sync protocol accepts', () => {
    const next = createIdGenerator((n) => new Uint8Array(randomBytes(n)));
    for (let i = 0; i < 200; i++) expect(EventId.safeParse(next()).success).toBe(true);
  });

  it('is strictly increasing within one millisecond, across a backwards clock, and across a counter overflow', () => {
    let now = 1_000;
    const next = createIdGenerator(fixedRandom(0xff), () => now); // counter seed 0x7ff
    const ids = [next(), next(), next()];
    now = 500; // the clock moved backwards
    ids.push(next(), next());
    now = 2_000;
    ids.push(next());
    for (let i = 0; i < 5_000; i++) ids.push(next()); // more than the 12-bit counter holds in one millisecond

    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
  });

  it('gives two devices that start in the same millisecond different ids', () => {
    const a = createIdGenerator(fixedRandom(1), () => 5_000)();
    const b = createIdGenerator(fixedRandom(2), () => 5_000)();
    expect(a).not.toBe(b);
  });
});

describe('randomBytesFromUuidV4', () => {
  it('drops the version and variant digits and keeps the 30 random ones', () => {
    // 00112233-4455-4677-8899-aabbccddeeff: digit 12 is the version '4', digit 16 the variant '8'.
    expect(hex(randomBytesFromUuidV4('00112233-4455-4677-8899-aabbccddeeff'))).toBe('001122334455' + '677' + '899aabbccddeeff');
  });

  it('rejects a string that is not a UUID', () => {
    expect(() => randomBytesFromUuidV4('nope')).toThrow('not a UUID');
  });
});

describe('platformRandomBytes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses Web Crypto when present', () => {
    const getRandomValues = vi.fn((a: Uint8Array) => a.fill(7));
    vi.stubGlobal('crypto', { getRandomValues });
    expect(Array.from(platformRandomBytes(4))).toEqual([7, 7, 7, 7]);
    expect(getRandomValues).toHaveBeenCalledTimes(1);
  });

  it('falls back to Expo uuidv4 when Web Crypto is missing or throws, also for more than 15 bytes', () => {
    const uuidv4 = vi.fn(() => randomUUID());
    vi.stubGlobal('crypto', undefined);
    vi.stubGlobal('expo', { uuidv4 });
    expect(platformRandomBytes(10)).toHaveLength(10);
    expect(uuidv4).toHaveBeenCalledTimes(1);
    expect(platformRandomBytes(40)).toHaveLength(40);
    expect(uuidv4).toHaveBeenCalledTimes(1 + 3); // 15 bytes per call

    vi.stubGlobal('crypto', {
      getRandomValues: () => {
        throw new Error('not implemented');
      },
    });
    expect(platformRandomBytes(10)).toHaveLength(10);
    expect(uuidv4).toHaveBeenCalledTimes(1 + 3 + 1);
  });

  it('falls back to Math.random when there is nothing else', () => {
    vi.stubGlobal('crypto', undefined);
    vi.stubGlobal('expo', undefined);
    expect(platformRandomBytes(10)).toHaveLength(10);
    expect(new Set(platformRandomBytes(64)).size).toBeGreaterThan(8);
  });
});

describe('newId', () => {
  it('returns valid, unique, increasing ids', () => {
    const ids = Array.from({ length: 100 }, () => newId());
    expect(ids.every((id) => EventId.safeParse(id).success)).toBe(true);
    expect(new Set(ids).size).toBe(100);
    expect([...ids].sort()).toEqual(ids);
  });
});
