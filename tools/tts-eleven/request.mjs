// One ElevenLabs text-to-speech request for pilot.mjs and retake.mjs, with the same retry rule as
// tools/tts-azure/generate.mjs: a network error, 429 or 5xx is retried with a growing wait (the response's
// retry-after header wins), any other failure stops at once. Dependency-free.
export const MAX_RETRIES = 6;
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Both voices are needed by any line of either gender, so a missing --m or --f is an error up front (not a request
 * to /text-to-speech/undefined halfway through a run).
 */
export function requireVoices(voices) {
  const missing = ['m', 'f'].filter((g) => !voices[g] || String(voices[g]).startsWith('--'));
  if (missing.length) throw new Error(`missing voice id: pass ${missing.map((g) => `--${g} <voice id>`).join(' and ')}`);
  return voices;
}

/**
 * @param {{ voice: string, text: string, model: string, key: string }} p
 * @param {{ fetch?: typeof fetch, sleep?: (ms: number) => Promise<void>, log?: (msg: string) => void }} [deps] for tests
 * @returns {Promise<{ audio: Buffer, cost: string | null }>}
 */
export async function speak({ voice, text, model, key }, deps = {}) {
  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? sleepMs;
  const log = deps.log ?? console.error;
  for (let attempt = 0; ; attempt += 1) {
    let res;
    try {
      res = await doFetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model }),
      });
    } catch (e) {
      if (attempt >= MAX_RETRIES) throw e;
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    if (res.ok) return { audio: Buffer.from(await res.arrayBuffer()), cost: res.headers.get('character-cost') };
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_RETRIES) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
    const ra = Number(res.headers.get('retry-after'));
    const wait = ra > 0 ? ra * 1000 : Math.min(60000, 4000 * 2 ** attempt);
    log(`  HTTP ${res.status}, retrying in ${Math.round(wait / 1000)}s`);
    await sleep(wait);
  }
}
