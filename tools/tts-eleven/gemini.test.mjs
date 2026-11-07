import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askBatch, claimsPage, flagsFor, isDailyQuota, parseArgs, retryDelaySeconds, TRUSTED } from './gemini.mjs';

const quota = (metric, seconds) =>
  JSON.stringify({ error: { code: 429, details: [{ quotaId: metric }, { retryDelay: `${seconds}s` }] } }, null, 2);

test('a 429 per day waits for the next day; a per-minute 429 does not', () => {
  assert.equal(retryDelaySeconds(quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', 25664)), 25664);
  assert.equal(isDailyQuota(quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', 30)), true);
  assert.equal(isDailyQuota(quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', 30)), false);
  assert.equal(isDailyQuota('no details'), false);
});

const answer = (problem, ...issues) => ({ problem, issues: issues.map(([word, heard, kind]) => ({ word, heard, kind })) });

test('flags: every model at or above the threshold, and a trusted claim unless --all', () => {
  const lines = [
    { key: 'a', ar: 'كنت' },
    { key: 'b', ar: 'فيلم' },
    { key: 'c', ar: 'بقدر' },
    { key: 'd', ar: 'شو' },
  ];
  const byModel = {
    m1: new Map([
      ['a', answer(0.9, ['كنت', 'kuntu', 'msa_ending'])],
      ['b', answer(0.8, ['فيلم', 'filn', 'wrong_consonant'])],
      ['c', answer(0.9, ['بقدر', "bi'ader", 'wrong_vowel'])],
      ['d', answer(0.9, ['شو', 'shuu', 'wrong_vowel'])],
    ]),
    m2: new Map([
      ['a', answer(0.7, ['كنت', 'kuntu', 'msa_ending'], ['في', 'fii', 'wrong_vowel'])],
      ['b', answer(0.9, ['فيلم', 'filn', 'wrong_consonant'])],
      ['c', answer(0.3)],
    ]),
  };
  const flags = flagsFor(lines, byModel);
  assert.deepEqual(flags.map((f) => f.key), ['a']);
  assert.equal(flags[0].trusted.length, 2, 'the same claim from two models counts once');
  assert.deepEqual(flagsFor(lines, byModel, { all: true }).map((f) => f.key), ['a', 'b']);
  assert.ok(TRUSTED.includes('msa_ending') && !TRUSTED.includes('wrong_consonant') && !TRUSTED.includes('qaf'));
});

const response = (status, body) => ({
  ok: status === 200,
  status,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});
const ok = (answers, usageMetadata) =>
  response(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(answers) }] } }], usageMetadata });

test('askBatch numbers the clips, retries a 5xx and a per-minute 429, and stops on the daily quota', async () => {
  const batch = [
    { ar: 'كنت', heTranslit: 'כֻּנְת', audio: Buffer.from('a') },
    { ar: 'كان', heTranslit: 'כַּאן', audio: Buffer.from('b') },
  ];
  const sent = [];
  const replies = [
    response(503, 'busy'),
    response(429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', 10)),
    ok([{ clip: 1, problem: 0.9, issues: [] }, { clip: 2, problem: 0, issues: [] }], { promptTokenCount: 900, candidatesTokenCount: 40 }),
  ];
  const fetch = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return replies.shift();
  };
  const answers = await askBatch({ model: 'm', key: 'k', batch }, { fetch, sleep: async () => {}, log: () => {} });
  assert.equal(sent.length, 3);
  const parts = sent[0].contents[0].parts;
  assert.match(parts[0].text, /2 clips, numbered 1 to 2/);
  assert.match(parts[3].text, /^Clip 2\. Arabic: كان/);
  assert.equal(parts[4].inline_data.data, Buffer.from('b').toString('base64'));
  assert.equal(answers.get(1).problem, 0.9);
  assert.deepEqual(answers.usage, { promptTokenCount: 900, candidatesTokenCount: 40 });

  const daily = async () => response(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', 7200));
  await assert.rejects(askBatch({ model: 'm', key: 'k', batch }, { fetch: daily, sleep: async () => {} }), (e) => e.wait === 7200);
});

test('parseArgs keeps option values out of the positionals', () => {
  assert.deepEqual(parseArgs(['ask', 'l.json', '--model', 'g', 'app', 'out', '--wait']), {
    pos: ['ask', 'l.json', 'app', 'out'],
    opts: { model: 'g', wait: true },
  });
});

test('the claims page escapes the text and embeds each clip', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gemini-'));
  writeFileSync(join(dir, 'a.mp3'), 'mp3');
  const html = claimsPage(
    [{ key: 'a', trusted: [{ word: 'كنت', heard: 'kun<tu', kind: 'msa_ending' }], weak: [] }],
    [{ key: 'a', ar: 'كنت', heTranslit: 'כֻּנְת' }],
    dir,
    { title: 'T', lead: 'L' },
  );
  assert.match(html, /kun&lt;tu/);
  assert.match(html, /סיומת ספרותית/);
  assert.match(html, new RegExp(Buffer.from('mp3').toString('base64')));
});

test('the spending cap: the ledger since the start plus the worst case of the next request', async () => {
  const { checkCap, recordSpend, spentSince, SpendCap, usdOf, worstCaseUsd } = await import('./gemini.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'gemini-cap-'));
  const config = { ledger: join(dir, 'spend.jsonl'), since: '2026-11-06T23:35:00Z', cap: 3 };
  assert.equal(spentSince(config), 0);
  // Before the start: not counted.
  writeFileSync(config.ledger, `${JSON.stringify({ at: '2026-11-06T20:00:00Z', usd: 50 })}\n`);
  assert.equal(checkCap(20, config), 0);
  // Close to the cap: a 20-clip request's worst case does not fit, a smaller budget is refused with the spent total.
  recordSpend({ model: 'm', clips: 20, usage: { promptTokenCount: 2_000_000, candidatesTokenCount: 0, thoughtsTokenCount: 395_000 }, dir }, config);
  const spent = spentSince(config);
  assert.ok(Math.abs(spent - usdOf({ promptTokenCount: 2_000_000, thoughtsTokenCount: 395_000 })) < 1e-9);
  assert.ok(spent + worstCaseUsd(20) > 3);
  assert.throws(() => checkCap(20, config), (e) => e instanceof SpendCap && /Gemini cap reached: \$2\.98 of \$3; ask Ben/.test(e.message));
  assert.doesNotThrow(() => checkCap(1, { ...config, cap: 10 }));
});
