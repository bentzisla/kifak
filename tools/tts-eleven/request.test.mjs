// Run: node --test tools/tts-eleven
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireVoices, speak, MAX_RETRIES } from './request.mjs';

const ok = () => new Response(Buffer.from([1, 2, 3]), { status: 200, headers: { 'character-cost': '7' } });
const fail = (status, headers = {}) => new Response('nope', { status, headers });
const params = { voice: 'v1', text: 'مرحبا', model: 'eleven_v4', key: 'k' };

function deps(responses) {
  const waits = [];
  let calls = 0;
  return {
    waits,
    get calls() {
      return calls;
    },
    fetch: async () => {
      const r = responses[calls++];
      if (r instanceof Error) throw r;
      return r;
    },
    sleep: async (ms) => waits.push(ms),
    log: () => {},
  };
}

test('requireVoices accepts both ids and names the missing one', () => {
  assert.deepEqual(requireVoices({ m: 'a', f: 'b' }), { m: 'a', f: 'b' });
  assert.throws(() => requireVoices({ m: 'a', f: undefined }), /--f <voice id>/);
  assert.throws(() => requireVoices({ m: undefined, f: undefined }), /--m <voice id> and --f <voice id>/);
  assert.throws(() => requireVoices({ m: '--f', f: 'b' }), /--m/);
});

test('speak returns the audio and the credit cost', async () => {
  const d = deps([ok()]);
  const r = await speak(params, d);
  assert.deepEqual([...r.audio], [1, 2, 3]);
  assert.equal(r.cost, '7');
  assert.equal(d.calls, 1);
});

test('speak retries 429 and 5xx with growing waits, honouring retry-after', async () => {
  const d = deps([fail(429, { 'retry-after': '3' }), fail(503), fail(500), ok()]);
  await speak(params, d);
  assert.equal(d.calls, 4);
  assert.deepEqual(d.waits, [3000, 8000, 16000]);
});

test('speak retries a network error', async () => {
  const d = deps([new TypeError('fetch failed'), ok()]);
  await speak(params, d);
  assert.deepEqual(d.waits, [2000]);
});

test('speak does not retry a 4xx other than 429', async () => {
  const d = deps([fail(401), ok()]);
  await assert.rejects(speak(params, d), /401 nope/);
  assert.equal(d.calls, 1);
  assert.deepEqual(d.waits, []);
});

test('speak gives up after MAX_RETRIES retries', async () => {
  const d = deps(Array.from({ length: MAX_RETRIES + 2 }, () => fail(429)));
  await assert.rejects(speak(params, d), /429/);
  assert.equal(d.calls, MAX_RETRIES + 1);
});
