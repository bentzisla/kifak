import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ttsClipFor } from '../../packages/core/src/tts/ttsKey.ts';
import { batches, buildCards, foldArabic, formMatcher, itemForms, TIER_WEIGHT } from './select.mjs';
import { ANSWERS_FORMAT, renderPage, summarize } from './page.mjs';
import { parseArgs } from './index.mjs';

const t = (ar, heTranslit) => ({ ar, heTranslit });

/** A two-lesson course: دان is rare but used, بيت is core and used more, هلّق is core and never used. */
function course() {
  return {
    characters: [{ id: 'samira', gender: 'f' }],
    lexicon: {
      'w.udn': { id: 'w.udn', kind: 'word', text: t('دان', 'דַאן'), he: ['אוזן'], importance: 5, introducedIn: 'u16.l1', hearAlso: [{ ar: 'إدن', heTranslit: 'אִדְן', region: 'x' }] },
      'w.beet': { id: 'w.beet', kind: 'word', text: t('بيت', 'בֵּית'), he: ['בית'], importance: 1, introducedIn: 'u14.l1' },
      'w.halla2': { id: 'w.halla2', kind: 'word', text: t('هلّق', 'הַלַּא'), he: ['עכשיו'], importance: 1, introducedIn: 'u14.l1' },
      'c.keefak': { id: 'c.keefak', kind: 'chunk', text: { ar: 'كيفك؟', heTranslit: 'כִּיפַכּ', byGender: { m: t('كيفَك؟', 'כִּיפַכּ'), f: t('كيفِك؟', 'כִּיפִכּ') } }, he: ['מה שלומך'], introducedIn: 'u14.l2' },
      'f.biddi_X': { id: 'f.biddi_X', kind: 'frame', text: t('بدّي ___', 'בִּדִּי ___'), he: ['אני רוצה ___'], importance: 2, introducedIn: 'u14.l2' },
    },
    units: [
      {
        id: 'u14',
        lessons: ['u14.l1', 'u14.l2'],
        lessonsData: {
          'u14.l1': { id: 'u14.l1', exercises: [{ kind: 'intro_card', item: 'w.beet' }, { kind: 'listen_select', prompt: t('بالبيت', 'בִּלְבֵּית'), options: [t('بيتي كبير', 'בֵּיתִי כְּבִּיר')] }] },
          'u14.l2': { id: 'u14.l2', exercises: [{ kind: 'intro_card', item: 'c.keefak' }, { kind: 'tile_build', answer: t('بدّي بيت', 'בִּדִּי בֵּית'), items: ['f.biddi_X', 'w.beet'] }] },
        },
      },
      {
        id: 'u16',
        lessons: ['u16.l1'],
        lessonsData: { 'u16.l1': { id: 'u16.l1', exercises: [{ kind: 'intro_card', item: 'w.udn' }, { kind: 'read_select', prompt: t('داني بتوجعني', 'דַאנִי בִּתְוַגְּעַנִי') }] } },
      },
    ],
  };
}

test('foldArabic drops harakat, shadda and punctuation and unifies alef and ta marbuta', () => {
  assert.equal(foldArabic('إنتَ'), ' انت ');
  assert.equal(foldArabic('بدّي قهوة، لو سمحت!'), ' بدي قهوه لو سمحت ');
});

test('itemForms: each alternative, each gender, a frame by its longest fixed part', () => {
  assert.deepEqual(itemForms({ text: t('إنتَ / إنتِ', '') }), ['انت']);
  assert.deepEqual(itemForms({ text: t('بدّي ___', '') }), ['بدي']);
  assert.deepEqual(itemForms(course().lexicon['c.keefak']), ['كيفك']);
});

test('formMatcher: a word takes spoken clitics, a phrase and a short word must match as they are', () => {
  assert.ok(formMatcher('دان')(foldArabic('داني بتوجعني')));
  assert.ok(formMatcher('بيت')(foldArabic('أنا بالبيت')));
  assert.ok(!formMatcher('بيت')(foldArabic('بيتزا')));
  assert.ok(!formMatcher('يا')(foldArabic('ياها')));
  assert.ok(formMatcher('لو سمحت')(foldArabic('قهوة لو سمحت')));
});

test('buildCards ranks by importance weight × (1 + exercise refs + lines) and carries the intro clips', () => {
  const cards = buildCards(course());
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  // بيت: two exercises name it, three lines contain it (بالبيت, بيتي كبير, بدّي بيت).
  assert.equal(byId['w.beet'].refs, 2);
  assert.equal(byId['w.beet'].lines, 3);
  assert.equal(byId['w.beet'].score, TIER_WEIGHT[1] * 6);
  assert.equal(byId['w.udn'].score, TIER_WEIGHT[5] * 3);
  // A frame counts only the exercises that name it.
  assert.equal(byId['f.biddi_X'].lines, 0);
  assert.equal(cards[0].id, 'w.beet');
  // The clip on the card is the intro-card clip the app plays; a gendered item has both.
  assert.equal(byId['w.beet'].audio[0].key, ttsClipFor(course().lexicon['w.beet'].text, 'm').key);
  assert.deepEqual(byId['c.keefak'].audio.map((a) => a.key), ['m', 'f'].map((g) => ttsClipFor(course().lexicon['c.keefak'].text, g).key));
  // Examples: lines that contain the item, the plain form first, never the item itself.
  assert.deepEqual(byId['w.beet'].examples.map((e) => e.ar), ['بدّي بيت', 'بالبيت']);
});

test('buildCards: --first puts ids on top in order, --unit keeps one unit', () => {
  assert.deepEqual(buildCards(course(), { first: ['w.udn', 'w.halla2'] }).slice(0, 2).map((c) => c.id), ['w.udn', 'w.halla2']);
  assert.deepEqual(buildCards(course(), { unit: 'u16' }).map((c) => c.id), ['w.udn']);
});

test('batches splits in order and numbers from 1', () => {
  const b = batches([1, 2, 3, 4, 5], 2);
  assert.deepEqual(b.map((x) => [x.number, x.cards]), [[1, [1, 2]], [2, [3, 4]], [3, [5]]]);
});

test('renderPage escapes text, has the three marks per card and embeds the batch meta', () => {
  const cards = buildCards(course());
  cards[0].he = ['<b>בית</b>'];
  const html = renderPage({ number: 1, cards }, { audioSrc: (k) => `audio/${k}.mp3`, total: 1 });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('&lt;b&gt;בית&lt;/b&gt;'));
  assert.equal((html.match(/<button type="button" data-mark="ok">/g) ?? []).length, cards.length);
  assert.equal((html.match(/<button type="button" data-mark="fix">/g) ?? []).length, cards.length);
  assert.equal((html.match(/<button type="button" data-mark="unsure">/g) ?? []).length, cards.length);
  assert.ok(html.includes(`audio/${cards[0].audio[0].key}.mp3`));
  const meta = JSON.parse(/<script type="application\/json" id="meta">(.*?)<\/script>/s.exec(html)[1]);
  assert.equal(meta.format, ANSWERS_FORMAT);
  assert.deepEqual(meta.ids, cards.map((c) => c.id));
  // A missing clip is said, not silent.
  assert.ok(renderPage({ number: 1, cards }, {}).includes('אין הקלטה'));
});

test('summarize counts marks and lists what to fix', () => {
  const s = summarize({
    format: ANSWERS_FORMAT,
    batch: 1,
    reviewer: { place: 'עכו' },
    answers: [
      { id: 'w.udn', mark: 'fix', note: 'إدن' },
      { id: 'w.beet', mark: 'ok', note: '' },
      { id: 'w.halla2', mark: null, note: 'هلأ' },
    ],
  });
  assert.deepEqual(s.counts, { ok: 1, fix: 1, unsure: 0, none: 1 });
  assert.deepEqual(s.toFix.map((x) => x.id), ['w.udn', 'w.halla2']);
  assert.throws(() => summarize({ format: 'other', answers: [] }));
});

test('parseArgs', () => {
  const o = parseArgs(['--batch', '2', '--unit', 'u16,u17', '--first', 'w.udn', '--link']);
  assert.equal(o.batch, 2);
  assert.deepEqual(o.unit, ['u16', 'u17']);
  assert.deepEqual(o.first, ['w.udn']);
  assert.equal(o.link, true);
  assert.throws(() => parseArgs(['--batch', '0']));
  assert.throws(() => parseArgs(['--nope']));
});
