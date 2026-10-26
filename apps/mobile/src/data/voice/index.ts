/*
 * The learner's own recordings (ADR 0016 §4, §7 answer 4): each unit keeps its first and its latest recording of the
 * unit's final `speak_respond` (`voiceCaptureOf`), ON THE DEVICE ONLY. The list lives in the active store's `kv`
 * (`voice_recordings`, device-only like every kv row, so "reset progress" forgets it), the files in that store's folder
 * (`voiceDirOf`), which `clearVoiceRecordings` deletes whenever a store is wiped. Never synced, never in a problem report
 * or a client error, never in a content pack. What to keep and what to prune is core's `addVoiceRecording`.
 */
import { addVoiceRecording, VOICE_MAX_FILES, type VoiceRecording } from '@app/core';

import { activeStoreId, getRepo, PRIMARY_STORE, type StoreId } from '../stores';
import type { ProgressRepo } from '../types';
import { voiceFiles } from './files';
import type { VoiceFiles } from './filesTypes';

export type { VoiceFiles } from './filesTypes';

export const VOICE_RECORDINGS_KEY = 'voice_recordings';

/** The folder of a store's recordings: `primary`, or `user-<storeKey>` (store keys are lower-case letters, digits and hyphens). */
export function voiceDirOf(id: StoreId): string {
  return id === PRIMARY_STORE ? 'primary' : `user-${id.slice('user:'.length)}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The kept list, read defensively: a missing or hand-edited value is an empty list, bad entries are dropped. */
export function parseVoiceRecordings(raw: string | null): VoiceRecording[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (r): r is VoiceRecording =>
      isRecord(r) &&
      typeof r.unitId === 'string' &&
      (r.slot === 'first' || r.slot === 'latest') &&
      typeof r.file === 'string' &&
      /^[\w.-]+$/.test(r.file) &&
      !r.file.startsWith('.') &&
      typeof r.bytes === 'number' &&
      typeof r.recordedAt === 'number',
  );
}

/** The file extension of a recorder's file (`.m4a` from expo-audio, `.wav` from the recognizer); a web blob URL has none. */
function extOf(uri: string): string {
  return /\.(m4a|wav|caf|aac|mp4|3gp|webm|ogg)$/i.exec(uri.split('?')[0]!)?.[1]?.toLowerCase() ?? 'webm';
}

export interface VoiceStoreDeps {
  files: VoiceFiles;
  repo: () => Pick<ProgressRepo, 'getKv' | 'setKv'>;
  storeId: () => StoreId;
  max?: number;
}

export function createVoiceStore(deps: VoiceStoreDeps) {
  // One change at a time: a keep and a wipe never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const queue = <T>(job: () => Promise<T>): Promise<T> => {
    const next = chain.then(job, job);
    chain = next.catch(() => undefined);
    return next;
  };
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const l of [...listeners]) l();
  };

  return {
    available: () => deps.files.available(),

    /** Keeps the recording at `sourceUri` as `unitId`'s first (none yet) or latest one. Never throws. */
    keep(unitId: string, sourceUri: string, now: number): Promise<void> {
      if (!deps.files.available()) return Promise.resolve();
      const repo = deps.repo();
      const dir = voiceDirOf(deps.storeId());
      return queue(async () => {
        try {
          const list = parseVoiceRecordings(await repo.getKv(VOICE_RECORDINGS_KEY));
          const file = `${unitId}.${now}.${extOf(sourceUri)}`;
          const bytes = await deps.files.save(dir, file, sourceUri);
          if (bytes === null) return;
          const next = addVoiceRecording(list, { unitId, file, bytes, recordedAt: now }, deps.max ?? VOICE_MAX_FILES);
          await repo.setKv(VOICE_RECORDINGS_KEY, JSON.stringify(next.list));
          await deps.files.remove(dir, next.remove);
          changed();
        } catch (e) {
          console.warn('[voice] could not keep the recording', e);
        }
      });
    },

    /** Calls `listener` after a recording was kept or a store's recordings were deleted. Returns the unsubscribe function. */
    onChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** The active store's kept recordings. */
    async list(): Promise<VoiceRecording[]> {
      try {
        return parseVoiceRecordings(await deps.repo().getKv(VOICE_RECORDINGS_KEY));
      } catch {
        return [];
      }
    },

    /** A URI the shared player can play for `rec` of the active store, or null. */
    uriOf(rec: VoiceRecording): Promise<string | null> {
      return deps.files.playableUri(voiceDirOf(deps.storeId()), rec.file);
    },

    /** Deletes every recording of store `id` (its list goes with the store's kv). Call after the store's `resetAll`. */
    clear(id: StoreId): Promise<void> {
      return queue(async () => {
        await deps.files.clear(voiceDirOf(id));
        changed();
      });
    },

    /**
     * The learner's "delete my recordings" (Settings; the microphone permission text promises it, audit SEC-01): every
     * recording of the active store goes, the progress stays.
     */
    removeAll(): Promise<void> {
      const repo = deps.repo();
      const dir = voiceDirOf(deps.storeId());
      return queue(async () => {
        await repo.setKv(VOICE_RECORDINGS_KEY, '[]');
        await deps.files.clear(dir);
        changed();
      });
    },
  };
}

export const voiceStore = createVoiceStore({ files: voiceFiles, repo: getRepo, storeId: activeStoreId });

export function clearVoiceRecordings(id: StoreId): Promise<void> {
  return voiceStore.clear(id);
}
