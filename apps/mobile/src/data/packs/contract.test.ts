import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { CourseBundle } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { buildBundle } from '../../../../../tools/build-packs/src/build';
import { CONTENT_SCHEMA_VERSION, buildPacks, type TtsManifestRow } from '../../../../../tools/build-packs/src/packs';
import { assembleCourse } from './assemble';
import { decodeAudioBundle } from './audioBundle';
import { emptySlots, parseRemoteManifest } from './manifest';
import { SUPPORTED_SCHEMA_VERSION } from './types';
import { BASE_URL, bundledSlotsOf, fakeClip, serve } from './testing/fixtures';
import { MemoryIO } from './testing/memoryIO';
import { loadLocal, runUpdate } from './update';

/*
 * The app side against what tools/build-packs really writes for the real course: the hand-written types and parsers
 * in this folder must accept it, and downloading all of it must rebuild the bundle that course.json holds, exactly.
 */

const bundle = buildBundle(fileURLToPath(new URL('../../../../../content', import.meta.url).href));
/** Exactly what `pnpm build-content` writes to generated/content/course.json. */
const courseJson = JSON.parse(JSON.stringify(bundle)) as CourseBundle;
const unitIds = courseJson.units.map((u) => u.id);

// A few clips per unit (the real mp3s are not needed to test the container and the extraction).
const rows: TtsManifestRow[] = unitIds.flatMap((u, i) => [
  { key: (i * 2 + 1).toString(16).padStart(16, '0'), sources: [`${u}.l1#1:tile_build`] },
  { key: (i * 2 + 2).toString(16).padStart(16, '0'), sources: [`${u}.l1#2:tile_build`, `${unitIds[(i + 1) % unitIds.length]}.l1#2:tile_build`] },
]);
const built = buildPacks({ bundle, ttsRows: rows, minAppVersion: '1.0.0', readClip: (key) => fakeClip(key) });
const shell = { ...courseJson, version: 'shell', characters: [], lexicon: {}, units: [] } as unknown as CourseBundle;
const decode = (path: string) => JSON.parse(new TextDecoder().decode(built.files.get(path)!));

describe('app code vs. the packs tools/build-packs writes for the real course', () => {
  it('parses the real manifest', () => {
    const parsed = parseRemoteManifest(JSON.parse(new TextDecoder().decode(built.files.get('manifest.json')!)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toEqual(built.manifest);
    expect(parsed.value.order).toEqual(unitIds);
  });

  it('the schemaVersion the compiler writes is the one the app supports', () => {
    expect(built.manifest.schemaVersion).toBe(CONTENT_SCHEMA_VERSION);
    expect(SUPPORTED_SCHEMA_VERSION).toBe(CONTENT_SCHEMA_VERSION);
  });

  it('parses the manifest `pnpm build-content` wrote, when it has run', () => {
    const file = fileURLToPath(new URL('../../../../../generated/packs/manifest.json', import.meta.url).href);
    if (!existsSync(file)) return;
    expect(parseRemoteManifest(JSON.parse(readFileSync(file, 'utf8')))).toMatchObject({ ok: true });
  });

  it('assembling the core, the lexicon and all unit packs reproduces course.json', () => {
    const packs = {
      core: decode(built.manifest.core.file),
      lexicon: decode(built.manifest.lexicon.file),
      units: unitIds.map((id) => decode(built.manifest.units[id]!.file)),
      schemaVersion: built.manifest.schemaVersion,
    };
    expect(assembleCourse(shell, packs)).toEqual(courseJson);
  });

  it('decodes the real audio bundles', () => {
    let clips = 0;
    for (const entry of Object.values(built.manifest.units)) {
      if (!entry.audio) continue;
      const decoded = decodeAudioBundle(built.files.get(entry.audio.file)!);
      expect(decoded.size).toBe(entry.audio.clips);
      clips += decoded.size;
    }
    expect(clips).toBeGreaterThan(unitIds.length);
  });

  it('downloads all of it into an empty app, and loading it back rebuilds course.json', async () => {
    const io = new MemoryIO();
    serve(io, built);
    const summary = await runUpdate({ io, baseUrl: BASE_URL, baseline: emptySlots() }, { unitIds });
    expect(summary.status).toBe('updated');
    expect([...(summary.units ?? [])].sort()).toEqual([...unitIds].sort()); // pack order is by id (r01 before u00)
    expect(summary.downloaded).toHaveLength(2 + unitIds.length + Object.values(built.manifest.units).filter((u) => u.audio).length);

    const local = await loadLocal(io);
    expect(local.problems).toEqual([]);
    expect(assembleCourse(shell, local)).toEqual(courseJson);
    expect([...local.clipKeys].sort()).toEqual(rows.map((r) => r.key).sort());
  });

  it('downloads nothing when the app bundles exactly this build', async () => {
    const io = new MemoryIO();
    serve(io, built);
    expect(await runUpdate({ io, baseUrl: BASE_URL, baseline: bundledSlotsOf(built, unitIds) })).toMatchObject({ status: 'up-to-date', downloaded: [] });
    expect(io.fileRequests).toEqual([]);
  });

  it('downloads only what a new build changed (one edited unit)', async () => {
    const edited = JSON.parse(JSON.stringify(bundle)) as CourseBundle;
    (edited.units[2]!.lessonsData[0] as unknown as { note: string }).note = 'changed';
    const next = buildPacks({ bundle: edited, ttsRows: rows, minAppVersion: '1.0.0', readClip: (key) => fakeClip(key) });
    const io = new MemoryIO();
    serve(io, next);
    const summary = await runUpdate({ io, baseUrl: BASE_URL, baseline: bundledSlotsOf(built, unitIds) });
    expect(summary).toMatchObject({ status: 'updated', units: [unitIds[2]], downloaded: [next.manifest.units[unitIds[2]!]!.file] });
  });
});
