import { describe, expect, it } from 'vitest';

import { decodeAudioBundle as decodeInTool, encodeAudioBundle } from '../../../../../tools/build-packs/src/audio-bundle';
import { AUDIO_BUNDLE_MAGIC, decodeAudioBundle } from './audioBundle';

const clips = new Map<string, Uint8Array>([
  ['0123456789abcdef', Uint8Array.from([0xff, 0xfb, 0x90, 1, 2, 3])],
  ['fedcba9876543210', Uint8Array.from([0xff, 0xfb, 0x90, 9])],
  ['0000000000000000', new Uint8Array(0)],
]);
const fixture = encodeAudioBundle(clips);

describe('decodeAudioBundle (the tool\'s decoder, reused by the app)', () => {
  it('is the very decoder the build tool tests', () => {
    expect(decodeAudioBundle).toBe(decodeInTool);
  });

  it('decodes a bundle written by encodeAudioBundle, clip for clip', () => {
    const decoded = decodeAudioBundle(fixture);
    expect([...decoded.keys()].sort()).toEqual([...clips.keys()].sort());
    for (const [key, bytes] of clips) expect(Array.from(decoded.get(key)!)).toEqual(Array.from(bytes));
  });

  it('starts with the ADB1 magic', () => {
    expect(AUDIO_BUNDLE_MAGIC).toBe('ADB1');
    expect(String.fromCharCode(...fixture.subarray(0, 4))).toBe('ADB1');
  });

  it('throws on a file that is not a bundle or is cut short (an HTML error page, a partial download)', () => {
    expect(() => decodeAudioBundle(new TextEncoder().encode('<!doctype html><html></html>'))).toThrow(/bad magic/);
    expect(() => decodeAudioBundle(fixture.subarray(0, 5))).toThrow();
    expect(() => decodeAudioBundle(fixture.subarray(0, fixture.length - 2))).toThrow(/outside the data section/);
  });
});
