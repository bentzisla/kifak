// Which ElevenLabs voice speaks a line of lines.json (ADR 0015 §1, §1a), from tools/tts-eleven/voices.json.
//  - A line with `speaker` (a character-voice line of a `characterVoices` unit, u27+) uses that character's voice.
//    A speaker whose voice is `pending` (or missing from the map) falls back to the gender voice and is reported as
//    pending: pilot.mjs, retake.mjs and apply.mjs skip it unless --allow-pending, so nobody ships it by accident.
//  - Every other line uses the gender voice: `--m` / `--f` when given, else the map's `defaults`.
// Dependency-free and pure, except loadVoiceMap.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const VOICE_MAP_PATH = fileURLToPath(new URL('./voices.json', import.meta.url));

export function loadVoiceMap(path = VOICE_MAP_PATH) {
  const map = JSON.parse(readFileSync(path, 'utf8'));
  for (const g of ['m', 'f']) if (!map.defaults?.[g]?.id) throw new Error(`${path}: defaults.${g}.id is missing`);
  return { defaults: map.defaults, characters: map.characters ?? {} };
}

/**
 * @param line a lines.json row `{ key, gender, speaker?, ... }`
 * @param map loadVoiceMap()
 * @param cli `{ m?, f? }` voice ids from --m / --f (override the gender defaults, never a character's own voice)
 * @returns {{ id: string, name: string, pending: boolean, speaker?: string }}
 */
export function voiceForLine(line, map, cli = {}) {
  const gender = line.gender === 'f' ? 'f' : 'm';
  const byGender = () => {
    const id = cli[gender] ?? map.defaults[gender].id;
    return { id, name: voiceName(id, map) };
  };
  if (!line.speaker) return { ...byGender(), pending: false };
  const own = map.characters[line.speaker];
  if (!own || own.pending || !own.id) return { ...byGender(), pending: true, speaker: line.speaker };
  return { id: own.id, name: own.name ?? own.id, pending: false, speaker: line.speaker };
}

/** The name of a voice id (defaults first, then the characters), or the id itself. */
export function voiceName(id, map) {
  for (const v of Object.values(map.defaults)) if (v.id === id) return v.name;
  for (const v of Object.values(map.characters)) if (v.id === id && v.name) return v.name;
  return id;
}

/** Splits lines into those to make now and those whose speaker's voice is pending (kept unless `allowPending`). */
export function splitPending(lines, map, allowPending = false) {
  const pending = lines.filter((l) => voiceForLine(l, map).pending);
  return { ready: allowPending ? lines : lines.filter((l) => !voiceForLine(l, map).pending), pending };
}
