/**
 * Audio bundle: one file per unit holding that unit's mp3 clips, keyed by `ttsKey`.
 *
 * Pure module (no Node APIs, no TextEncoder/TextDecoder, no imports) so the app can reuse the same decoder later.
 *
 * Layout:
 *   bytes 0-3          ASCII "ADB1"
 *   bytes 4-7          uint32 little-endian N = byte length of the index
 *   bytes 8 .. 8+N-1   UTF-8 JSON index {"clips":{"<key>":[offset,length],...}}, keys sorted
 *   bytes 8+N ..       data section: the clips concatenated in index order
 * `offset` is relative to the start of the data section (byte 8+N).
 */

export const AUDIO_BUNDLE_MAGIC = "ADB1";
const HEADER_BYTES = 8;

function utf8Encode(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

function utf8Decode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]!;
    let cp: number;
    let extra: number;
    if (b < 0x80) [cp, extra] = [b, 0];
    else if ((b & 0xe0) === 0xc0) [cp, extra] = [b & 0x1f, 1];
    else if ((b & 0xf0) === 0xe0) [cp, extra] = [b & 0x0f, 2];
    else if ((b & 0xf8) === 0xf0) [cp, extra] = [b & 0x07, 3];
    else throw new Error("audio bundle: invalid UTF-8 in index");
    if (i + extra >= bytes.length) throw new Error("audio bundle: truncated UTF-8 in index");
    for (let k = 1; k <= extra; k++) {
      const cb = bytes[i + k]!;
      if ((cb & 0xc0) !== 0x80) throw new Error("audio bundle: invalid UTF-8 in index");
      cp = (cp << 6) | (cb & 0x3f);
    }
    out += String.fromCodePoint(cp);
    i += extra + 1;
  }
  return out;
}

/** Packs clips into one container. Deterministic: the index is sorted by key, whatever the map's insertion order. */
export function encodeAudioBundle(clips: Map<string, Uint8Array>): Uint8Array {
  const keys = [...clips.keys()].sort();
  const entries: string[] = [];
  let offset = 0;
  for (const key of keys) {
    const length = clips.get(key)!.length;
    // Built by hand, not with JSON.stringify(object): a plain object would reorder integer-like keys.
    entries.push(`${JSON.stringify(key)}:[${offset},${length}]`);
    offset += length;
  }
  const index = utf8Encode(`{"clips":{${entries.join(",")}}}`);

  const out = new Uint8Array(HEADER_BYTES + index.length + offset);
  for (let i = 0; i < AUDIO_BUNDLE_MAGIC.length; i++) out[i] = AUDIO_BUNDLE_MAGIC.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, index.length, true);
  out.set(index, HEADER_BYTES);
  let at = HEADER_BYTES + index.length;
  for (const key of keys) {
    const clip = clips.get(key)!;
    out.set(clip, at);
    at += clip.length;
  }
  return out;
}

/**
 * Reads a container written by `encodeAudioBundle`. The clips are views into `bytes` (no copy): slice them if
 * `bytes` is reused. Throws an Error on a bad magic, a truncated file or an index entry outside the data section.
 */
export function decodeAudioBundle(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < HEADER_BYTES) throw new Error("audio bundle: file too short");
  for (let i = 0; i < AUDIO_BUNDLE_MAGIC.length; i++) {
    if (bytes[i] !== AUDIO_BUNDLE_MAGIC.charCodeAt(i)) throw new Error("audio bundle: bad magic");
  }
  const indexLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
  const dataStart = HEADER_BYTES + indexLength;
  if (dataStart > bytes.length) throw new Error("audio bundle: index is cut off");

  let index: unknown;
  try {
    index = JSON.parse(utf8Decode(bytes.subarray(HEADER_BYTES, dataStart)));
  } catch (e) {
    throw new Error(`audio bundle: unreadable index (${e instanceof Error ? e.message : String(e)})`);
  }
  const rawClips = (index as { clips?: unknown } | null)?.clips;
  if (rawClips === null || typeof rawClips !== "object" || Array.isArray(rawClips)) {
    throw new Error("audio bundle: index has no clips object");
  }

  const dataLength = bytes.length - dataStart;
  const clips = new Map<string, Uint8Array>();
  for (const [key, span] of Object.entries(rawClips)) {
    const [offset, length] = Array.isArray(span) ? span : [];
    if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0) {
      throw new Error(`audio bundle: bad index entry for ${key}`);
    }
    if (offset + length > dataLength) throw new Error(`audio bundle: clip ${key} is outside the data section`);
    clips.set(key, bytes.subarray(dataStart + offset, dataStart + offset + length));
  }
  return clips;
}
