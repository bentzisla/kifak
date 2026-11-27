import { describe, expect, it } from 'vitest';

import { assembleCourse } from './assemble';
import { collectGarbage, loadClipKeys, loadLocal, runUpdate } from './update';
import { audioFile, BASE_URL, buildServer, bundledSlotsOf, fakeClip, makeBundle, serve, unitFile, type BundleSpec } from './testing/fixtures';
import { MemoryIO, networkError } from './testing/memoryIO';
import { SUPPORTED_SCHEMA_VERSION, type AppliedManifest, type SlotState, type UpdateOptions } from './types';

/*
 * The whole content-store flow against an in-memory file system and server: what is fetched, what is verified, what
 * survives a failure, what is deleted. The platform adapter (store.native.ts) is the only thing not covered here.
 */

const shared = 'aaaa000000000001';
const a = 'aaaa000000000002'; // only u01
const c = 'aaaa000000000003'; // only u02
const b = 'aaaa000000000004'; // only u03
const CLIPS = { [shared]: ['u01', 'u02'], [a]: ['u01'], [c]: ['u02'], [b]: ['u03'] };
const U3 = ['u01', 'u02', 'u03'];

const world = (spec: Partial<BundleSpec> = {}, clipVariant?: Record<string, number>) =>
  buildServer({ bundle: makeBundle({ units: U3, ...spec }), clips: CLIPS, clipVariant });

const v1 = world();
const bundledBundle = makeBundle({ units: U3 });
const baseline: SlotState = bundledSlotsOf(v1, U3);

const url = (file: string) => `${BASE_URL}/content/${file}`;
const run = (io: MemoryIO, opts?: UpdateOptions, base: SlotState = baseline) => runUpdate({ io, baseUrl: BASE_URL, baseline: base }, opts);
const fresh = (built = v1) => {
  const io = new MemoryIO();
  serve(io, built);
  return io;
};
const applied = (io: MemoryIO) => io.json('manifest.json') as AppliedManifest;

// The server's second version: u02 edited, a u04 added to the course, a new lexicon, and u02's own clip re-voiced.
const v2 = world({ units: [...U3, 'u04'], edited: ['u02'], lexiconNote: 'n' }, { [c]: 1 });

describe('runUpdate: first update', () => {
  it('does nothing without an apiBaseUrl', async () => {
    const io = fresh();
    const summary = await runUpdate({ io, baseUrl: '', baseline }, {});
    expect(summary).toMatchObject({ status: 'skipped', error: 'disabled' });
    expect(io.requests).toEqual([]);
    expect(io.files.size).toBe(0);
  });

  it('downloads nothing when the server has what the app bundles (only the manifest is fetched)', async () => {
    const io = fresh();
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'up-to-date', contentVersion: v1.manifest.contentVersion, downloaded: [], removed: 0 });
    expect(io.requests).toEqual([url('manifest.json')]);
    expect(io.files.size).toBe(0);
  });

  it('reports the units the server has a pack for, whether or not anything was downloaded', async () => {
    expect(await run(fresh())).toMatchObject({ status: 'up-to-date', serverUnits: U3 });
    expect(await run(fresh(v2))).toMatchObject({ status: 'updated', serverUnits: [...U3, 'u04'] });
    expect((await run(fresh(v2), { unitIds: ['u02', 'u99'] })).missingUnits).toEqual(['u99']);
  });

  it('downloads exactly the files whose hash differs, verifies them and commits the manifest', async () => {
    const io = fresh(v2);
    const summary = await run(io);
    const m = v2.manifest;
    expect(summary).toMatchObject({ status: 'updated', contentVersion: m.contentVersion, units: ['u02'], removed: 0 });
    expect(summary.downloaded).toEqual([m.core.file, m.lexicon.file, unitFile(v2, 'u02'), audioFile(v2, 'u02')]);
    expect(summary.downloadedBytes).toBe(m.core.size + m.lexicon.size + m.units.u02!.size + m.units.u02!.audio!.size);
    expect(io.fileRequests).toEqual(summary.downloaded.map(url));

    expect(io.paths()).toEqual(
      ['audio-index.json', `audio/${shared}.mp3`, `audio/${c}.mp3`, 'manifest.json', m.core.file, m.lexicon.file, unitFile(v2, 'u02')].sort(),
    );
    expect(Array.from(io.files.get(`audio/${c}.mp3`)!)).toEqual(Array.from(fakeClip(c, 1)));
    expect(Array.from(io.files.get(`audio/${shared}.mp3`)!)).toEqual(Array.from(fakeClip(shared, 0)));

    expect(applied(io)).toEqual({
      format: 1,
      packVersion: 1,
      schemaVersion: SUPPORTED_SCHEMA_VERSION,
      minAppVersion: '1.0.0',
      contentVersion: m.contentVersion,
      core: m.core,
      lexicon: m.lexicon,
      units: { u02: { file: m.units.u02!.file, size: m.units.u02!.size, sha256: m.units.u02!.sha256 } },
      audio: { u02: m.units.u02!.audio },
    });
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: { [shared]: ['u02'], [c]: ['u02'] } });
  });

  it('loads what it downloaded and the assembled course is the server\'s for those units', async () => {
    const io = fresh(v2);
    await run(io);
    const local = await loadLocal(io);
    expect(local.problems).toEqual([]);
    expect(local.core?.version).toBe('1');
    expect(local.units.map((u) => u.unit.id)).toEqual(['u02']);
    expect([...local.clipKeys].sort()).toEqual([shared, c].sort());
    const course = assembleCourse(bundledBundle, local);
    expect(course.units.map((u) => u.id)).toEqual(U3); // u04 is in the course now, but its pack was not requested
    expect((course.units[1]!.lessonsData[0] as unknown as { note: string }).note).toBe('edited');
    expect(course.course.sections[0]!.units.map((u) => u.id)).toEqual(['u01', 'u02', 'u03', 'u04']);
    expect(Object.keys(course.lexicon)).toContain('w.u04');
  });

  it('is up to date on the next run and fetches only the manifest', async () => {
    const io = fresh(v2);
    await run(io);
    io.requests.length = 0;
    const before = io.paths();
    expect(await run(io)).toMatchObject({ status: 'up-to-date', downloaded: [] });
    expect(io.requests).toEqual([url('manifest.json')]);
    expect(io.paths()).toEqual(before);
  });

  it('downloads a unit that is asked for and keeps the ones it already had', async () => {
    const io = fresh(v2);
    await run(io);
    const summary = await run(io, { unitIds: ['u04'] });
    expect(summary).toMatchObject({ status: 'updated', units: ['u04'] });
    expect(summary.downloaded).toEqual([unitFile(v2, 'u04')]);
    expect(Object.keys(applied(io).units).sort()).toEqual(['u02', 'u04']);
    expect(Object.keys(applied(io).audio)).toEqual(['u02']);
    const local = await loadLocal(io);
    expect(assembleCourse(bundledBundle, local).units.map((u) => u.id)).toEqual(['u01', 'u02', 'u03', 'u04']);
  });

  it('reports units the server does not have', async () => {
    const io = fresh(v1);
    expect(await run(io, { unitIds: ['u02', 'u99'] })).toMatchObject({ status: 'up-to-date', missingUnits: ['u99'] });
  });

  it('clears the leftovers of an interrupted download', async () => {
    const io = fresh(v2);
    await io.writeBytes('tmp/units_u02.part', Uint8Array.of(1, 2, 3));
    await run(io);
    expect(io.paths().filter((p) => p.startsWith('tmp/'))).toEqual([]);
  });
});

describe('runUpdate: failures leave the previous state intact', () => {
  /** An app that has v2's u02 applied and now meets a v3 of the server. */
  async function appliedV2() {
    const io = fresh(v2);
    await run(io);
    return io;
  }
  const v3 = world({ units: [...U3, 'u04'], edited: ['u01', 'u02'], editTag: '3', lexiconNote: 'n' }, { [c]: 1 });
  const snapshot = (io: MemoryIO) => new Map(io.files);

  it('rejects a file whose hash does not match, keeps the old manifest and loads the old content', async () => {
    const io = await appliedV2();
    const manifestBefore = io.files.get('manifest.json')!.slice();
    serve(io, v3);
    const bad = io.server.get(url(unitFile(v3, 'u02')))!.slice();
    bad[bad.length - 3] ^= 0xff; // same size, other bytes
    io.server.set(url(unitFile(v3, 'u02')), bad);

    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'failed', error: 'verify' });
    expect(summary.message).toMatch(/SHA-256/);
    expect(Array.from(io.files.get('manifest.json')!)).toEqual(Array.from(manifestBefore));
    const local = await loadLocal(io);
    expect(local.problems).toEqual([]);
    expect(local.units.map((u) => u.unit.id)).toEqual(['u02']);
    expect(local.units[0]!.unit.lessonsData[0]).toMatchObject({ note: 'edited' });
    expect(io.files.has(unitFile(v2, 'u02'))).toBe(true);
  });

  it('reuses the files of the failed run when it is retried, and then deletes what is no longer referenced', async () => {
    const io = await appliedV2();
    serve(io, v3);
    const good = io.server.get(url(unitFile(v3, 'u02')))!;
    io.server.set(url(unitFile(v3, 'u02')), good.slice(0, good.length - 1)); // truncated download
    expect(await run(io)).toMatchObject({ status: 'failed', error: 'verify' });
    // u01 came first and was fine: its file is on disk, not referenced yet
    expect(io.files.has(unitFile(v3, 'u01'))).toBe(true);

    io.server.set(url(unitFile(v3, 'u02')), good);
    io.requests.length = 0;
    const summary = await run(io);
    expect(summary.status).toBe('updated');
    expect(io.fileRequests).not.toContain(url(unitFile(v3, 'u01')));
    expect(io.fileRequests).toContain(url(unitFile(v3, 'u02')));
    expect(Object.keys(applied(io).units).sort()).toEqual(['u01', 'u02']);
    expect(io.files.has(unitFile(v2, 'u02'))).toBe(false); // the superseded version is gone
    expect(summary.removed).toBeGreaterThan(0);
  });

  it('survives a dropped connection during the audio download, and retries without fetching the packs again', async () => {
    const io = fresh(v2);
    io.failOn = (op, target) => (op === 'fetch' && target.includes('/audio/') ? networkError() : undefined);
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'failed', error: 'network' });
    expect(io.files.has('manifest.json')).toBe(false);
    expect((await loadLocal(io)).units).toEqual([]); // the app still runs on the bundle
    expect(io.paths().some((p) => p.startsWith('audio/'))).toBe(false);

    io.failOn = () => undefined;
    io.requests.length = 0;
    const retry = await run(io);
    expect(retry.status).toBe('updated');
    expect(io.fileRequests).toEqual([url(audioFile(v2, 'u02'))]);
    expect(retry.downloaded).toEqual([audioFile(v2, 'u02')]);
    expect((await loadLocal(io)).units.map((u) => u.unit.id)).toEqual(['u02']);
  });

  it('treats the web app\'s fallback page for a missing pack as a failed download, not as content', async () => {
    const io = fresh(v2);
    io.server.delete(url(unitFile(v2, 'u02')));
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'failed', error: 'verify' });
    expect(io.files.has('manifest.json')).toBe(false);
    expect(io.files.has(unitFile(v2, 'u02'))).toBe(false);
  });

  it('treats a manifest that is the fallback page, or not a manifest, as a server error', async () => {
    const io = fresh(v2);
    io.server.delete(url('manifest.json'));
    expect(await run(io)).toMatchObject({ status: 'failed', error: 'server' });
    io.server.set(url('manifest.json'), new TextEncoder().encode('{"hello":1}'));
    expect(await run(io)).toMatchObject({ status: 'failed', error: 'server' });
    expect(io.files.size).toBe(0);
  });

  it('refuses a manifest with a path outside the content directory', async () => {
    const io = fresh(v2);
    const evil = JSON.parse(JSON.stringify(v2.manifest));
    evil.units.u02.file = '../../outside.json';
    io.server.set(url('manifest.json'), new TextEncoder().encode(JSON.stringify(evil)));
    expect(await run(io)).toMatchObject({ status: 'failed', error: 'server' });
    expect(io.fileRequests).toEqual([]);
    expect(io.files.size).toBe(0);
  });

  it('refuses a manifest from a newer build with `unsupported` and changes nothing', async () => {
    const io = await appliedV2();
    const before = snapshot(io);
    const newer = JSON.parse(JSON.stringify(v3.manifest));
    newer.schemaVersion = SUPPORTED_SCHEMA_VERSION + 1;
    io.server.set(url('manifest.json'), new TextEncoder().encode(JSON.stringify(newer)));
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'failed', error: 'unsupported' });
    expect(summary.message).toContain(`schemaVersion ${SUPPORTED_SCHEMA_VERSION + 1} is newer than this app understands (${SUPPORTED_SCHEMA_VERSION})`);
    expect(io.files).toEqual(before);
  });

  it('keeps the old manifest when replacing it fails, and finishes the update on the next run', async () => {
    const io = await appliedV2();
    const manifestBefore = io.files.get('manifest.json')!.slice();
    serve(io, v3);
    io.failOn = (op, target) => (op === 'move' && target === 'manifest.json' ? new Error('disk full') : undefined);
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'failed', error: 'storage' });
    expect(Array.from(io.files.get('manifest.json')!)).toEqual(Array.from(manifestBefore));
    expect(io.files.has('manifest.json.tmp')).toBe(true); // the complete new manifest, not yet in place
    expect((await loadLocal(io)).units.map((u) => u.unit.lessonsData[0])).toEqual([expect.objectContaining({ note: 'edited' })]);
    expect(io.files.has(unitFile(v2, 'u02'))).toBe(true); // the old state's files are still all there

    io.failOn = () => undefined;
    expect((await run(io)).status).toBe('updated');
    expect(Object.keys(applied(io).units).sort()).toEqual(['u01', 'u02']);
    expect(io.files.has('manifest.json.tmp')).toBe(false);
  });

  it('recovers a manifest whose replacement was interrupted after the old one was removed', async () => {
    const io = await appliedV2();
    const intact = await loadLocal(io);
    // crash window: manifest.json deleted, the complete manifest.json.tmp not yet moved
    io.files.set('manifest.json.tmp', io.files.get('manifest.json')!);
    io.files.delete('manifest.json');
    const recovered = await loadLocal(io);
    expect(recovered.problems).toEqual([]);
    expect(recovered.units).toEqual(intact.units);
    expect(recovered.applied).toEqual(intact.applied);
    // and it is not a manifest from an interrupted write: a torn tmp is ignored
    io.files.set('manifest.json.tmp', io.files.get('manifest.json.tmp')!.slice(0, 20));
    expect((await loadLocal(io)).applied).toBeNull();
  });

  it('does not play a clip cut short by a crash, and repairs it on the retry', async () => {
    const io = fresh(v2);
    io.failOn = (op, target) => (op === 'writeBytes' && target === `audio/${c}.mp3` ? new Error('crash') : undefined);
    expect(await run(io)).toMatchObject({ status: 'failed', error: 'storage' });
    expect((await loadLocal(io)).clipKeys.size).toBe(0); // the index is only written after all clips
    io.failOn = () => undefined;
    // the first clip was left half written
    const written = [...io.files.keys()].filter((p) => p.startsWith('audio/'));
    expect(written.length).toBeGreaterThan(0);
    for (const p of written) io.files.set(p, io.files.get(p)!.slice(0, 2));
    expect((await run(io)).status).toBe('updated');
    expect(Array.from(io.files.get(`audio/${shared}.mp3`)!)).toEqual(Array.from(fakeClip(shared, 0)));
    expect(Array.from(io.files.get(`audio/${c}.mp3`)!)).toEqual(Array.from(fakeClip(c, 1)));
    expect([...(await loadLocal(io)).clipKeys].sort()).toEqual([shared, c].sort());
  });
});

describe('runUpdate: garbage collection', () => {
  it('deletes the files and clips of a state the server has gone back to (the bundled content again)', async () => {
    const io = fresh(v2);
    await run(io);
    serve(io, v1);
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'updated', units: ['u02'] });
    expect(summary.removed).toBe(5); // core, lexicon, u02 pack, and the two clips
    expect(io.paths()).toEqual(['audio-index.json', 'manifest.json']);
    expect(applied(io)).toMatchObject({ units: {}, audio: {} });
    expect(applied(io).core).toBeUndefined();
    const local = await loadLocal(io);
    expect(local.units).toEqual([]);
    expect(local.clipKeys.size).toBe(0);
  });

  it('keeps a clip while any unit that still needs it is applied, and replaces a re-voiced one', async () => {
    // v2b: the clip both u01 and u02 use is re-voiced, and u01 gets a re-voiced clip of its own
    const v2b = world({}, { [shared]: 1, [a]: 1 });
    const io = fresh(v2b);
    expect((await run(io)).units).toEqual(['u01', 'u02']);
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: { [shared]: ['u01', 'u02'], [a]: ['u01'], [c]: ['u02'] } });
    expect(Array.from(io.files.get(`audio/${shared}.mp3`)!)).toEqual(Array.from(fakeClip(shared, 1)));

    // v3b: u02's audio is the bundled one again (shared back to its first voice); u01's is new
    const v3b = world({}, { [a]: 1 });
    serve(io, v3b);
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'updated', units: ['u01', 'u02'] });
    expect(Object.keys(applied(io).audio)).toEqual(['u01']);
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: { [shared]: ['u01'], [a]: ['u01'] } });
    expect(io.paths().filter((p) => p.startsWith('audio/'))).toEqual([`audio/${a}.mp3`, `audio/${shared}.mp3`].sort()); // c went with u02
    // same length, other bytes: the shared clip was replaced, not skipped
    expect(Array.from(io.files.get(`audio/${shared}.mp3`)!)).toEqual(Array.from(fakeClip(shared, 0)));
  });

  it('rewrites a manifest that points at a file that is gone instead of staying broken', async () => {
    const io = fresh(v2);
    await run(io);
    io.files.delete(unitFile(v2, 'u02'));
    expect((await loadLocal(io)).problems.length).toBeGreaterThan(0);
    serve(io, v1); // u02 is the bundled version again, so nothing needs to be fetched
    const summary = await run(io);
    expect(summary.status).toBe('updated');
    expect((await loadLocal(io)).problems).toEqual([]);
  });

  it('fetches the audio again when the clip index is lost', async () => {
    const io = fresh(v2);
    await run(io);
    io.files.delete('audio-index.json');
    const summary = await run(io);
    expect(summary).toMatchObject({ status: 'updated', downloaded: [audioFile(v2, 'u02')] });
    expect((await loadLocal(io)).clipKeys.size).toBe(2);
  });

  it('collectGarbage never throws, even when the file system does', async () => {
    const io = fresh(v2);
    await run(io);
    io.list = async () => {
      throw new Error('no access');
    };
    expect(await collectGarbage(io, { units: {}, audio: {} }, {})).toBe(0);
  });
});

describe('loadLocal', () => {
  it('returns nothing, without complaint, on a first run', async () => {
    const local = await loadLocal(new MemoryIO());
    expect(local).toMatchObject({ units: [], applied: null, problems: [] });
    expect(local.core).toBeUndefined();
    expect(local.clipKeys.size).toBe(0);
  });

  const downloaded = async () => {
    const io = fresh(v2);
    await run(io, { unitIds: ['u02', 'u04'] });
    return io;
  };

  it.each([
    ['a pack file is missing', (io: MemoryIO) => io.files.delete(unitFile(v2, 'u02'))],
    ['a pack file has the wrong size', (io: MemoryIO) => io.files.set(v2.manifest.core.file, Uint8Array.of(1, 2, 3))],
    ['a pack file is not JSON', (io: MemoryIO) => io.files.set(unitFile(v2, 'u04'), new Uint8Array(v2.manifest.units.u04!.size).fill(0x41))],
    ['the manifest is not JSON', (io: MemoryIO) => io.files.set('manifest.json', new TextEncoder().encode('{nope'))],
    ['the manifest is from a newer app', (io: MemoryIO) => io.files.set('manifest.json', new TextEncoder().encode(JSON.stringify({ ...applied(io), schemaVersion: SUPPORTED_SCHEMA_VERSION + 1 })))],
  ])('ignores ALL downloaded packs when %s, and keeps the clips usable', async (_name, damage) => {
    const io = await downloaded();
    expect((await loadLocal(io)).units).toHaveLength(2);
    damage(io);
    const local = await loadLocal(io);
    expect(local.problems.length).toBeGreaterThan(0);
    expect(local.units).toEqual([]);
    expect(local.core).toBeUndefined();
    expect(local.lexicon).toBeUndefined();
    expect(local.applied).toBeNull();
    expect(local.clipKeys.size).toBe(2);
    expect(assembleCourse(makeBundle({ units: U3 }), local)).toEqual(makeBundle({ units: U3 }));
  });

  it('loadClipKeys reads the keys of the clip index and survives a damaged one', async () => {
    const io = await downloaded();
    expect([...(await loadClipKeys(io))].sort()).toEqual([shared, c].sort());
    io.files.set('audio-index.json', new TextEncoder().encode('{nope'));
    expect((await loadClipKeys(io)).size).toBe(0);
  });
});

describe('packs built for an older app than the running one (rule A)', () => {
  // The fixtures' server was built by app 1.0.0.
  it('downloads nothing from a manifest older than the app', async () => {
    const io = fresh(v2);
    const summary = await runUpdate({ io, baseUrl: BASE_URL, baseline, appVersion: '1.1.0' }, {});
    expect(summary).toMatchObject({ status: 'up-to-date', ignoredOlder: true, downloaded: [] });
    expect(io.requests).toEqual([url('manifest.json')]);
    expect(io.files.size).toBe(0);
  });

  it('still downloads the units the app does not bundle from an older manifest, and nothing the app bundles', async () => {
    // Ben, 2026-11-12: the Worker stayed at 1.10.29 while the phone ran 1.10.38 (bundling U00-U08 only). Every later unit
    // vanished, and its download "did not start".
    const io = fresh(v2);
    const summary = await runUpdate({ io, baseUrl: BASE_URL, baseline, appVersion: '1.1.0' }, { unitIds: ['u02', 'u04'] });
    expect(summary).toMatchObject({ status: 'updated', ignoredOlder: true, serverUnits: [...U3, 'u04'] });
    expect(summary.downloaded).toEqual([unitFile(v2, 'u04')]);
    expect(Object.keys(applied(io).units)).toEqual(['u04']);
    expect(applied(io).core).toBeUndefined();
    expect(applied(io).lexicon).toBeUndefined();

    // Loaded with the bundled units named: only u04. Without them, nothing (the old rule).
    const local = await loadLocal(io, '1.1.0', new Set(U3));
    expect(local.problems).toEqual([]);
    expect(local.core).toBeUndefined();
    expect(local.lexicon).toBeUndefined();
    expect(local.units.map((u) => u.unit.id)).toEqual(['u04']);
    expect((await loadLocal(io, '1.1.0')).units).toEqual([]);
  });

  it('loads only the non-bundled units of an older applied state that also holds bundled ones', async () => {
    const io = fresh(v2);
    expect((await run(io, { unitIds: ['u02', 'u04'] })).status).toBe('updated');
    expect(Object.keys(applied(io).units).sort()).toEqual(['u02', 'u04']);
    const local = await loadLocal(io, '1.1.0', new Set(U3));
    expect(local.core).toBeUndefined();
    expect(local.units.map((u) => u.unit.id)).toEqual(['u04']);
  });

  it('downloads as before from a manifest of the same or a newer version', async () => {
    expect((await runUpdate({ io: fresh(v2), baseUrl: BASE_URL, baseline, appVersion: '1.0.0' }, {})).status).toBe('updated');
    expect((await runUpdate({ io: fresh(v2), baseUrl: BASE_URL, baseline, appVersion: '0.9.0' }, {})).status).toBe('updated');
  });

  it('ignores packs already on the device that came from an older manifest, and uses them again for the same version', async () => {
    const io = fresh(v2);
    expect((await run(io)).status).toBe('updated');
    expect(applied(io).minAppVersion).toBe('1.0.0');
    expect((await loadLocal(io)).units).toHaveLength(1);
    const stale = await loadLocal(io, '1.1.0');
    expect(stale).toMatchObject({ units: [], applied: null });
    expect(stale.problems[0]).toContain('older');
    expect((await loadLocal(io, '1.0.0')).units).toHaveLength(1);
  });

  it('re-stamps the packs on the device after an app update whose packs did not change, so they are used again', async () => {
    // Ben, 2026-11-07: 1.10.21 changed no content. The packs on the phone kept 1.10.20's minAppVersion, the update found
    // nothing to fetch and never rewrote it, so every downloaded unit (U09 on) stayed hidden as "בקרוב".
    const io = fresh(v2);
    expect((await run(io)).status).toBe('updated');
    expect((await loadLocal(io, '1.1.0')).units).toEqual([]);
    serve(io, buildServer({ bundle: makeBundle({ units: [...U3, 'u04'], edited: ['u02'], lexiconNote: 'n' }), clips: CLIPS, clipVariant: { [c]: 1 }, minAppVersion: '1.1.0' }));
    io.requests.length = 0;
    const summary = await runUpdate({ io, baseUrl: BASE_URL, baseline, appVersion: '1.1.0' }, {});
    expect(summary).toMatchObject({ status: 'updated', downloaded: [] });
    expect(io.requests).toEqual([url('manifest.json')]);
    expect(applied(io).minAppVersion).toBe('1.1.0');
    expect((await loadLocal(io, '1.1.0')).units).toHaveLength(1);
    // And once re-stamped, the next run is up to date.
    expect((await runUpdate({ io, baseUrl: BASE_URL, baseline, appVersion: '1.1.0' }, {})).status).toBe('up-to-date');
  });

  it('treats an applied manifest without minAppVersion (written before) as the oldest', async () => {
    const io = fresh(v2);
    await run(io);
    const { minAppVersion: _drop, ...legacy } = applied(io);
    io.files.set('manifest.json', new TextEncoder().encode(JSON.stringify(legacy)));
    expect((await loadLocal(io, '1.8.0')).units).toEqual([]);
    expect((await loadLocal(io)).units).toHaveLength(1);
  });
});
