import { describe, expect, it } from 'vitest';

import { assembleCourse } from './assemble';
import { loadInventory, loadLocal, runRemoveUnit, runUpdate } from './update';
import { audioFile, BASE_URL, buildServer, bundledSlotsOf, makeBundle, serve, unitFile } from './testing/fixtures';
import { MemoryIO } from './testing/memoryIO';
import type { AppliedManifest, SlotState, UpdateOptions } from './types';

/*
 * Removing a downloaded unit (the storage screen's trash button) and measuring what is downloaded: the commit order,
 * the clips that stay because another unit needs them, and that a failure leaves the downloaded content as it was.
 */

const shared = 'bbbb000000000001'; // u01 and u02
const a = 'bbbb000000000002'; // only u01
const c = 'bbbb000000000003'; // only u02
const CLIPS = { [shared]: ['u01', 'u02'], [a]: ['u01'], [c]: ['u02'] };
const U3 = ['u01', 'u02', 'u03'];

/** The server has u01..u04; u01 and u02 are edited and their clips re-voiced, so they differ from what the app bundles (u01..u03). */
const server = buildServer({
  bundle: makeBundle({ units: [...U3, 'u04'], edited: ['u01', 'u02'] }),
  clips: CLIPS,
  clipVariant: { [shared]: 1, [a]: 1, [c]: 1 },
});
const bundledBundle = makeBundle({ units: U3 });
const baseline: SlotState = bundledSlotsOf(buildServer({ bundle: bundledBundle, clips: CLIPS }), U3);

const run = (io: MemoryIO, opts?: UpdateOptions) => runUpdate({ io, baseUrl: BASE_URL, baseline }, opts);
const applied = (io: MemoryIO) => io.json('manifest.json') as AppliedManifest;
const clips = (io: MemoryIO) => io.paths().filter((p) => p.startsWith('audio/'));

/** A device that downloaded u01 and u02 (updates of bundled units, sharing a clip) and u04 (not bundled). */
async function downloaded(): Promise<MemoryIO> {
  const io = new MemoryIO();
  serve(io, server);
  expect((await run(io, { unitIds: ['u01', 'u02', 'u04'] })).status).toBe('updated');
  return io;
}

describe('runRemoveUnit', () => {
  it('deletes the pack and the clips only that unit needs, and keeps a clip another downloaded unit uses', async () => {
    const io = await downloaded();
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: { [shared]: ['u01', 'u02'], [a]: ['u01'], [c]: ['u02'] } });

    expect(await runRemoveUnit(io, 'u01')).toBe(true);

    expect(Object.keys(applied(io).units).sort()).toEqual(['u02', 'u04']);
    expect(Object.keys(applied(io).audio)).toEqual(['u02']);
    expect(io.files.has(unitFile(server, 'u01'))).toBe(false);
    expect(clips(io)).toEqual([`audio/${shared}.mp3`, `audio/${c}.mp3`].sort()); // `a` went with u01, `shared` stays for u02
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: { [shared]: ['u02'], [c]: ['u02'] } });
    // what the other units and the shared packs need is untouched
    expect(io.files.has(unitFile(server, 'u02'))).toBe(true);
    expect(io.files.has(unitFile(server, 'u04'))).toBe(true);
    expect(io.files.has(server.manifest.core.file)).toBe(true);
    expect(io.files.has(server.manifest.lexicon.file)).toBe(true);
    expect((await loadLocal(io)).problems).toEqual([]);
  });

  it('deleting the last unit with that clip deletes the clip', async () => {
    const io = await downloaded();
    await runRemoveUnit(io, 'u01');
    await runRemoveUnit(io, 'u02');
    expect(clips(io)).toEqual([]);
    expect(applied(io).audio).toEqual({});
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: {} });
  });

  it('puts a bundled unit back to its bundled version, and takes a not-bundled unit out of the course', async () => {
    const io = await downloaded();
    const edited = (course: ReturnType<typeof assembleCourse>, id: string) =>
      (course.units.find((u) => u.id === id)!.lessonsData[0] as unknown as { note: string }).note;

    let course = assembleCourse(bundledBundle, await loadLocal(io));
    expect(edited(course, 'u02')).toBe('edited');
    expect(course.units.map((u) => u.id)).toEqual(['u01', 'u02', 'u03', 'u04']);

    await runRemoveUnit(io, 'u02');
    await runRemoveUnit(io, 'u04');

    course = assembleCourse(bundledBundle, await loadLocal(io));
    expect(edited(course, 'u02')).toBe(''); // the bundled copy
    expect(edited(course, 'u01')).toBe('edited'); // the other download is still there
    expect(course.units.map((u) => u.id)).toEqual(['u01', 'u02', 'u03']);
  });

  it('is false, and changes nothing, for a unit that was never downloaded or when nothing is downloaded', async () => {
    const io = await downloaded();
    const before = new Map(io.files);
    expect(await runRemoveUnit(io, 'u03')).toBe(false); // bundled only
    expect(await runRemoveUnit(io, 'u99')).toBe(false);
    expect(io.files).toEqual(before);
    expect(await runRemoveUnit(new MemoryIO(), 'u01')).toBe(false);
  });

  it('does not leave a half-removed unit behind when the manifest cannot be written', async () => {
    const io = await downloaded();
    const before = new Map(io.files);
    io.failOn = (op, target) => (op === 'writeText' && target.startsWith('manifest.json') ? new Error('disk full') : undefined);
    expect(await runRemoveUnit(io, 'u01')).toBe(false);
    io.failOn = () => undefined;
    expect(io.files.get(unitFile(server, 'u01'))).toEqual(before.get(unitFile(server, 'u01')));
    expect(Object.keys(applied(io).units).sort()).toEqual(['u01', 'u02', 'u04']);
    expect((await loadLocal(io)).problems).toEqual([]);
  });

  it('survives a crash after the manifest was committed: the unit is gone, and the next removal cleans up its clips', async () => {
    const io = await downloaded();
    io.failOn = (op, target) => (op === 'writeText' && target.startsWith('audio-index.json') ? new Error('killed') : undefined);
    expect(await runRemoveUnit(io, 'u01')).toBe(false);
    io.failOn = () => undefined;

    expect(Object.keys(applied(io).units).sort()).toEqual(['u02', 'u04']);
    const local = await loadLocal(io);
    expect(local.problems).toEqual([]);
    expect(local.units.map((u) => u.unit.id).sort()).toEqual(['u02', 'u04']);
    expect(clips(io)).toContain(`audio/${a}.mp3`); // u01's own clip is still on disk, harmlessly

    expect(await runRemoveUnit(io, 'u04')).toBe(true);
    expect(clips(io)).toEqual([`audio/${shared}.mp3`, `audio/${c}.mp3`].sort());
    expect(io.json('audio-index.json')).toEqual({ format: 1, clips: { [shared]: ['u02'], [c]: ['u02'] } });
  });
});

describe('loadInventory', () => {
  it('is empty on a first run and for damaged state', async () => {
    expect(await loadInventory(new MemoryIO())).toEqual({});
    const io = await downloaded();
    io.files.set('manifest.json', new TextEncoder().encode('{nope'));
    expect(await loadInventory(io)).toEqual({});
  });

  it('is the size of the pack plus the audio bundle per downloaded unit', async () => {
    const io = await downloaded();
    const m = server.manifest;
    expect(await loadInventory(io)).toEqual({
      u01: m.units.u01!.size + m.units.u01!.audio!.size,
      u02: m.units.u02!.size + m.units.u02!.audio!.size,
      u04: m.units.u04!.size,
    });
    expect(audioFile(server, 'u01')).toBeTruthy();
  });

  it('forgets a removed unit, and counts a unit whose pack file is gone as not downloaded', async () => {
    const io = await downloaded();
    await runRemoveUnit(io, 'u01');
    io.files.delete(unitFile(server, 'u04'));
    expect(Object.keys(await loadInventory(io)).sort()).toEqual(['u02']);
  });
});
