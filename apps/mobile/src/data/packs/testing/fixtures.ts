import type { CourseBundle } from '@app/content-schema';

import { buildPacks, type BuiltPacks } from '../../../../../../tools/build-packs/src/packs';
import type { MemoryIO } from './memoryIO';
import { baselineFromManifest } from '../manifest';
import type { RemoteManifest, SlotState } from '../types';

export const BASE_URL = 'https://api.test';

export interface BundleSpec {
  version?: string;
  /** Units that have content, in this order. */
  units: string[];
  /** The course: unit ids per section. Default: all units in one section. */
  sections?: string[][];
  /** Changes the content of these units (so their hash differs). */
  edited?: string[];
  /** Makes the edit different from another edit of the same unit. */
  editTag?: string;
  /** Changes the course structure. */
  courseNote?: string;
  /** Changes the lexicon. */
  lexiconNote?: string;
}

/** A small `CourseBundle` with the same structure as the real one (only what the packs and the assembly look at). */
export function makeBundle(spec: BundleSpec): CourseBundle {
  const sections = spec.sections ?? [spec.units];
  const version = spec.version ?? '1';
  return {
    version,
    course: {
      id: 'test',
      version,
      note: spec.courseNote ?? '',
      sections: sections.map((ids, i) => ({ id: `s${i}`, units: ids.map((id) => ({ id })) })),
    },
    characters: [{ id: 'ch1' }],
    lexicon: Object.fromEntries(
      spec.units.map((u) => [`w.${u}`, { id: `w.${u}`, introducedIn: `${u}.l1`, note: spec.lexiconNote ?? '' }]),
    ),
    units: spec.units.map((id) => ({
      id,
      lessonsData: [{ id: `${id}.l1`, note: spec.edited?.includes(id) ? `edited${spec.editTag ?? ''}` : '' }],
    })),
  } as unknown as CourseBundle;
}

export interface ServerSpec {
  bundle: CourseBundle;
  /** ttsKey -> the units whose lessons use it. */
  clips?: Record<string, string[]>;
  /** ttsKey -> a variant number; different variants have different bytes. */
  clipVariant?: Record<string, number>;
  /** The app version the packs were built with (default 1.0.0). */
  minAppVersion?: string;
}

export const fakeClip = (key: string, variant = 0): Uint8Array => Uint8Array.from([...new TextEncoder().encode(`${key}#${variant}`), 0xff, 0xfb, 0x90]);

/** The packs a server would serve for `spec`, built by the real tool. */
export function buildServer(spec: ServerSpec): BuiltPacks {
  const rows = Object.entries(spec.clips ?? {}).map(([key, units]) => ({ key, sources: units.map((u) => `${u}.l1#1:tile_build`) }));
  return buildPacks({
    bundle: spec.bundle,
    ttsRows: rows,
    minAppVersion: spec.minAppVersion ?? '1.0.0',
    readClip: (key) => fakeClip(key, spec.clipVariant?.[key] ?? 0),
  });
}

/** Makes `io` serve `built` under `<BASE_URL>/content/`. */
export function serve(io: MemoryIO, built: BuiltPacks): void {
  io.server.clear();
  for (const [path, bytes] of built.files) io.server.set(`${BASE_URL}/content/${path}`, bytes);
}

/** The slots of the bundled content: the app was built from `built`, bundling `unitIds`. */
export function bundledSlotsOf(built: BuiltPacks, unitIds: string[]): SlotState {
  return baselineFromManifest(built.manifest as unknown as RemoteManifest, unitIds);
}

/** Hash-affecting fields only; used to pick a pack file by unit. */
export const unitFile = (built: BuiltPacks, id: string): string => built.manifest.units[id]!.file;
export const audioFile = (built: BuiltPacks, id: string): string => built.manifest.units[id]!.audio!.file;
