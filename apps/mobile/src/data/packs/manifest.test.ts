import { describe, expect, it } from 'vitest';

import { baselineFromManifest, diffSlots, emptySlots, normalizeBaseUrl, packFileName, parseAppliedManifest, parseRemoteManifest, planUpdate } from './manifest';
import { audioFile, buildServer, bundledSlotsOf, makeBundle, unitFile } from './testing/fixtures';
import { SUPPORTED_SCHEMA_VERSION, type AppliedManifest, type RemoteManifest, type SlotState } from './types';

const CLIPS = { aaaa000000000001: ['u01'], aaaa000000000002: ['u02'], aaaa000000000003: ['u03'] };

/** The server's content for a course of u01..u03 where `edited` units and the lexicon/core can differ. */
function server(opts: { edited?: string[]; editTag?: string; clipVariant?: Record<string, number>; lexiconNote?: string; courseNote?: string; units?: string[] } = {}) {
  const units = opts.units ?? ['u01', 'u02', 'u03'];
  return buildServer({
    bundle: makeBundle({ units, edited: opts.edited, editTag: opts.editTag, lexiconNote: opts.lexiconNote, courseNote: opts.courseNote }),
    clips: CLIPS,
    clipVariant: opts.clipVariant,
  });
}
const remoteOf = (built: ReturnType<typeof server>) => built.manifest as unknown as RemoteManifest;
const kinds = (plan: ReturnType<typeof planUpdate>) => plan.fetch.map((f) => (f.unitId ? `${f.kind}:${f.unitId}` : f.kind));

describe('parseRemoteManifest', () => {
  const built = server();
  const raw = () => JSON.parse(JSON.stringify(built.manifest)) as Record<string, any>;

  it('accepts what tools/build-packs writes', () => {
    const parsed = parseRemoteManifest(raw());
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.order).toEqual(['u01', 'u02', 'u03']);
      expect(parsed.value.units.u02!.audio!.clips).toBe(1);
      expect(parsed.value.core.file).toBe(built.manifest.core.file);
    }
  });

  it('calls a manifest from a newer build unsupported, whatever else is different in it', () => {
    const newer = SUPPORTED_SCHEMA_VERSION + 1;
    for (const patch of [{ schemaVersion: newer }, { packVersion: 2 }, { schemaVersion: newer, core: 'a different shape', units: null }]) {
      const parsed = parseRemoteManifest({ ...raw(), ...patch });
      expect(parsed).toMatchObject({ ok: false, code: 'unsupported' });
    }
  });

  it('rejects a manifest that is not one (the SPA fallback page, garbage, a missing part)', () => {
    for (const bad of [null, 'html', [], {}, { ...raw(), contentVersion: '' }, { ...raw(), core: undefined }, { ...raw(), units: [] }]) {
      expect(parseRemoteManifest(bad)).toMatchObject({ ok: false, code: 'invalid' });
    }
  });

  it('rejects file names that are not exactly the hashed name (no path tricks)', () => {
    const m = raw();
    m.units.u01.file = '../../etc/passwd';
    expect(parseRemoteManifest(m)).toMatchObject({ ok: false, code: 'invalid' });
    const m2 = raw();
    m2.units['../x'] = m2.units.u01;
    expect(parseRemoteManifest(m2)).toMatchObject({ ok: false, code: 'invalid' });
    const m3 = raw();
    m3.units.u01.audio.file = 'audio/u02.' + m3.units.u01.audio.sha256.slice(0, 16) + '.bin';
    expect(parseRemoteManifest(m3)).toMatchObject({ ok: false, code: 'invalid' });
    const m4 = raw();
    m4.lexicon.sha256 = 'nothex';
    expect(parseRemoteManifest(m4)).toMatchObject({ ok: false, code: 'invalid' });
    const m5 = raw();
    m5.core.size = 10 ** 12;
    expect(parseRemoteManifest(m5)).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('treats a unit without audio as audio: null', () => {
    const m = raw();
    expect(m.units.u01.audio).not.toBeNull();
    delete m.units.u01.audio;
    const parsed = parseRemoteManifest(m);
    expect(parsed.ok && parsed.value.units.u01!.audio).toBe(null);
  });

  it('builds the file names from the hash', () => {
    const sha = 'ab'.repeat(32);
    expect(packFileName.core(sha)).toBe('core.abababababababab.json');
    expect(packFileName.unit('u07')(sha)).toBe('units/u07.abababababababab.json');
    expect(packFileName.audio('u07')(sha)).toBe('audio/u07.abababababababab.bin');
  });
});

describe('parseAppliedManifest', () => {
  const applied: AppliedManifest = {
    format: 1,
    packVersion: 1,
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    contentVersion: 'abc',
    minAppVersion: '1.0.0',
    units: {},
    audio: {},
  };
  it('round-trips what the store writes', () => {
    const built = server();
    const full: AppliedManifest = {
      ...applied,
      core: built.manifest.core,
      lexicon: built.manifest.lexicon,
      units: { u02: { file: unitFile(built, 'u02'), size: built.manifest.units.u02!.size, sha256: built.manifest.units.u02!.sha256 } },
      audio: { u02: built.manifest.units.u02!.audio! },
    };
    expect(parseAppliedManifest(JSON.parse(JSON.stringify(full)))).toEqual({ ok: true, value: full });
    expect(parseAppliedManifest(JSON.parse(JSON.stringify(applied)))).toEqual({ ok: true, value: applied });
  });
  it('rejects other formats, newer versions and bad entries', () => {
    expect(parseAppliedManifest({ ...applied, format: 2 })).toMatchObject({ ok: false, code: 'invalid' });
    expect(parseAppliedManifest({ ...applied, schemaVersion: SUPPORTED_SCHEMA_VERSION + 1 })).toMatchObject({ ok: false, code: 'unsupported' });
    expect(parseAppliedManifest({ ...applied, units: { u01: { file: 'units/u01.x.json', size: 1, sha256: 'a'.repeat(64) } } })).toMatchObject({ ok: false });
    expect(parseAppliedManifest({ ...applied, units: [] })).toMatchObject({ ok: false });
    expect(parseAppliedManifest(null)).toMatchObject({ ok: false });
  });
});

describe('baselineFromManifest', () => {
  it('describes only the units the app really bundles', () => {
    const built = server();
    const b = baselineFromManifest(remoteOf(built), ['u01', 'u03', 'u99']);
    expect(Object.keys(b.units)).toEqual(['u01', 'u03']);
    expect(Object.keys(b.audio)).toEqual(['u01', 'u03']);
    expect(b.core).toBe(built.manifest.core);
    expect(b.lexicon).toBe(built.manifest.lexicon);
  });
});

describe('planUpdate: which files to fetch', () => {
  const v1 = server();
  const baseline = bundledSlotsOf(v1, ['u01', 'u02', 'u03']);

  it('fetches nothing when the server has what is bundled', () => {
    const plan = planUpdate({ remote: remoteOf(v1), applied: emptySlots(), baseline });
    expect(plan.fetch).toEqual([]);
    expect(plan.next).toEqual(emptySlots());
    expect(plan.missingUnits).toEqual([]);
  });

  it('fetches only the pack whose hash differs, plus the audio of that unit if it differs', () => {
    const v2 = server({ edited: ['u02'] });
    const plan = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline });
    expect(kinds(plan)).toEqual(['unit:u02']);
    expect(plan.next.units.u02!.file).toBe(unitFile(v2, 'u02'));
    expect(plan.next.core).toBeUndefined();
    expect(plan.next.audio).toEqual({});

    const v3 = server({ clipVariant: { aaaa000000000001: 1 } });
    expect(kinds(planUpdate({ remote: remoteOf(v3), applied: emptySlots(), baseline }))).toEqual(['audio:u01']);
  });

  it('fetches core and lexicon when they differ, before units, and audio last', () => {
    const v2 = server({ edited: ['u01', 'u03'], lexiconNote: 'n', courseNote: 'n', clipVariant: { aaaa000000000001: 1, aaaa000000000002: 1 } });
    const plan = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline });
    expect(kinds(plan)).toEqual(['core', 'lexicon', 'unit:u01', 'unit:u03', 'audio:u01', 'audio:u02']);
  });

  it('does not fetch a file that is already downloaded with the server hash', () => {
    const v2 = server({ edited: ['u02'], lexiconNote: 'n' });
    const first = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline });
    const again = planUpdate({ remote: remoteOf(v2), applied: first.next, baseline });
    expect(again.fetch).toEqual([]);
    expect(again.next).toEqual(first.next);
  });

  it('fetches the new version when the downloaded one is older', () => {
    const v2 = server({ edited: ['u02'] });
    const applied = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline }).next;
    const v3 = buildServer({ bundle: makeBundle({ units: ['u01', 'u02', 'u03'], edited: ['u02'], version: '3', lexiconNote: 'x' }), clips: CLIPS });
    expect(kinds(planUpdate({ remote: remoteOf(v3), applied, baseline }))).toEqual(['core', 'lexicon']);
  });

  it('drops a downloaded copy when the bundled one is the server version again (rollback)', () => {
    const v2 = server({ edited: ['u02'] });
    const applied = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline }).next;
    expect(applied.units.u02).toBeDefined();
    const plan = planUpdate({ remote: remoteOf(v1), applied, baseline });
    expect(plan.fetch).toEqual([]);
    expect(plan.next).toEqual(emptySlots());
  });

  it('keeps downloaded units it was not asked to update, and drops ones the server no longer has', () => {
    const v2 = server({ edited: ['u01', 'u02', 'u03'] });
    const applied = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline }).next;
    const v3 = server({ edited: ['u01', 'u02'], editTag: 'v3', units: ['u01', 'u02'] }); // u03 gone from the server
    const plan = planUpdate({ remote: remoteOf(v3), applied, baseline, unitIds: ['u01'] });
    expect(plan.next.units.u01!.sha256).toBe(v3.manifest.units.u01!.sha256); // updated
    expect(plan.next.units.u02!.sha256).toBe(applied.units.u02!.sha256); // kept at the old version
    expect(plan.next.units.u03).toBeUndefined(); // gone
    expect(kinds(plan)).toEqual(expect.arrayContaining(['unit:u01']));
    expect(kinds(plan)).not.toContain('unit:u02');
  });

  it('downloads units that are not bundled when they are asked for, never otherwise', () => {
    const v2 = server({ units: ['u01', 'u02', 'u03', 'u04'] });
    const bundledU1 = bundledSlotsOf(v1, ['u01']);
    const withoutAsking = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline: bundledU1 });
    expect(withoutAsking.fetch.filter((f) => f.kind === 'unit' || f.kind === 'audio').map((f) => f.unitId)).not.toContain('u04');
    const asked = planUpdate({ remote: remoteOf(v2), applied: emptySlots(), baseline: bundledU1, unitIds: ['u04', 'u02'] });
    expect(kinds(asked)).toContain('unit:u02');
    expect(kinds(asked)).toContain('unit:u04');
    expect(asked.next.units.u02!.file).toBe(unitFile(v2, 'u02'));
    expect(asked.next.audio.u02!.file).toBe(audioFile(v2, 'u02'));
  });

  it('reports units that were asked for but the server does not have', () => {
    const plan = planUpdate({ remote: remoteOf(v1), applied: emptySlots(), baseline, unitIds: ['u02', 'u77', 'u50'] });
    expect(plan.missingUnits).toEqual(['u50', 'u77']);
  });

  it('with an empty baseline (unreadable bundled manifest) fetches everything it is asked for', () => {
    const plan = planUpdate({ remote: remoteOf(v1), applied: emptySlots(), baseline: emptySlots(), unitIds: ['u01'] });
    expect(kinds(plan)).toEqual(['core', 'lexicon', 'unit:u01', 'audio:u01']);
  });
});

describe('diffSlots', () => {
  const v1 = server();
  const a = bundledSlotsOf(v1, ['u01', 'u02', 'u03']);
  it('is empty for equal states and names what differs otherwise', () => {
    expect(diffSlots(a, a).changed).toBe(false);
    const v2 = server({ edited: ['u03'], lexiconNote: 'n' });
    const b = bundledSlotsOf(v2, ['u01', 'u02', 'u03']);
    expect(diffSlots(b, a)).toEqual({ core: false, lexicon: true, units: ['u03'], changed: true });
    const none: SlotState = emptySlots();
    expect(diffSlots(none, a)).toMatchObject({ core: true, lexicon: true, units: ['u01', 'u02', 'u03'] });
  });
});

describe('normalizeBaseUrl', () => {
  it('keeps an http(s) origin without the trailing slash and disables everything else', () => {
    expect(normalizeBaseUrl('https://arabic-api.example.workers.dev/')).toBe('https://arabic-api.example.workers.dev');
    expect(normalizeBaseUrl(' http://192.168.1.5:8787 ')).toBe('http://192.168.1.5:8787');
    for (const off of ['', '   ', undefined, null, 5, 'arabic-api.example.dev', 'ftp://x.y', 'https://']) expect(normalizeBaseUrl(off)).toBe('');
  });
});
