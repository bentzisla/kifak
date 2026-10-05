import { describe, expect, it } from "vitest";
import { decodeAudioBundle, encodeAudioBundle } from "./audio-bundle";

const bytes = (...n: number[]) => Uint8Array.from(n);
const ascii = (b: Uint8Array) => String.fromCharCode(...b);

describe("audio bundle", () => {
  it("round-trips clips of different sizes, including an empty one", () => {
    const clips = new Map<string, Uint8Array>([
      ["b0b0b0b0b0b0b0b0", bytes(1, 2, 3, 4, 5)],
      ["a1a1a1a1a1a1a1a1", bytes(255, 0, 128)],
      ["c2c2c2c2c2c2c2c2", new Uint8Array(0)],
      ["d3d3d3d3d3d3d3d3", Uint8Array.from({ length: 70000 }, (_, i) => i % 251)],
    ]);
    const decoded = decodeAudioBundle(encodeAudioBundle(clips));
    expect([...decoded.keys()].sort()).toEqual([...clips.keys()].sort());
    for (const [key, clip] of clips) expect(Array.from(decoded.get(key)!)).toEqual(Array.from(clip));
  });

  it("writes ADB1, the little-endian index length, a sorted index and the clips in index order", () => {
    const out = encodeAudioBundle(
      new Map([
        ["bb", bytes(9, 9, 9)],
        ["aa", bytes(7, 7)],
      ]),
    );
    const index = '{"clips":{"aa":[0,2],"bb":[2,3]}}';
    expect(ascii(out.subarray(0, 4))).toBe("ADB1");
    expect(Array.from(out.subarray(4, 8))).toEqual([index.length, 0, 0, 0]);
    expect(ascii(out.subarray(8, 8 + index.length))).toBe(index);
    expect(Array.from(out.subarray(8 + index.length))).toEqual([7, 7, 9, 9, 9]);
  });

  it("is deterministic whatever the insertion order, and sorts integer-like keys as strings", () => {
    const a = new Map([
      ["10", bytes(1)],
      ["2", bytes(2)],
      ["1", bytes(3)],
    ]);
    const b = new Map([...a].reverse());
    const out = encodeAudioBundle(a);
    expect(Array.from(encodeAudioBundle(b))).toEqual(Array.from(out));
    const index = '{"clips":{"1":[0,1],"10":[1,1],"2":[2,1]}}';
    expect(ascii(out.subarray(8, 8 + index.length))).toBe(index);
  });

  it("stores non-ASCII keys as UTF-8", () => {
    const clips = new Map([
      ["مرحبا", bytes(1)],
      ["😀", bytes(2, 3)],
    ]);
    const out = encodeAudioBundle(clips);
    expect(Array.from(decodeAudioBundle(out).get("😀")!)).toEqual([2, 3]);
    expect(Array.from(decodeAudioBundle(out).get("مرحبا")!)).toEqual([1]);
    const indexLength = new DataView(out.buffer).getUint32(4, true);
    expect(new TextDecoder().decode(out.subarray(8, 8 + indexLength))).toBe('{"clips":{"مرحبا":[0,1],"😀":[1,2]}}');
  });

  it("round-trips an empty bundle", () => {
    const out = encodeAudioBundle(new Map());
    expect(out.length).toBe(8 + '{"clips":{}}'.length);
    expect(decodeAudioBundle(out).size).toBe(0);
  });

  it("decodes a bundle that is a view into a larger buffer", () => {
    const out = encodeAudioBundle(new Map([["aa", bytes(4, 5, 6)]]));
    const big = new Uint8Array(out.length + 11);
    big.set(out, 5);
    expect(Array.from(decodeAudioBundle(big.subarray(5, 5 + out.length)).get("aa")!)).toEqual([4, 5, 6]);
  });

  it("rejects a bad magic, a short file, a cut-off index and an entry outside the data", () => {
    const good = encodeAudioBundle(new Map([["aa", bytes(1, 2, 3)]]));
    const wrongMagic = good.slice();
    wrongMagic[3] = 0x32;
    expect(() => decodeAudioBundle(wrongMagic)).toThrow(/bad magic/);
    expect(() => decodeAudioBundle(good.subarray(0, 5))).toThrow(/too short/);
    expect(() => decodeAudioBundle(good.subarray(0, 12))).toThrow(/cut off/);
    expect(() => decodeAudioBundle(good.subarray(0, good.length - 1))).toThrow(/outside the data section/);
  });
});
