import { describe, expect, it } from 'vitest';

import type { StoreId } from '../stores';
import type { VoiceFiles } from './filesTypes';
import { createVoiceStore, parseVoiceRecordings, VOICE_RECORDINGS_KEY, voiceDirOf, voiceStore } from './index';

function fakes() {
  const files = new Map<string, number>();
  const kv = new Map<string, string>();
  const fs: VoiceFiles = {
    available: () => true,
    async save(dir, name) {
      files.set(`${dir}/${name}`, 1000);
      return 1000;
    },
    async playableUri(dir, name) {
      return files.has(`${dir}/${name}`) ? `file:///${dir}/${name}` : null;
    },
    async remove(dir, names) {
      for (const n of names) files.delete(`${dir}/${n}`);
    },
    async clear(dir) {
      for (const k of [...files.keys()]) if (k.startsWith(`${dir}/`)) files.delete(k);
    },
  };
  const repo = {
    getKv: async (k: string) => kv.get(k) ?? null,
    setKv: async (k: string, v: string) => {
      kv.set(k, v);
    },
  };
  return { files, kv, fs, repo };
}

describe('voice store', () => {
  it('keeps first and latest per unit in the store folder, deletes the replaced latest', async () => {
    const f = fakes();
    const store = createVoiceStore({ files: f.fs, repo: () => f.repo, storeId: () => 'user:abcdef12' });
    await store.keep('u01', 'file:///cache/recording-1.m4a', 1);
    await store.keep('u01', 'file:///cache/voice-capture.wav', 2);
    await store.keep('u01', 'file:///cache/recording-3.m4a', 3);
    expect([...f.files.keys()]).toEqual(['user-abcdef12/u01.1.m4a', 'user-abcdef12/u01.3.m4a']);
    const list = await store.list();
    expect(list.map((r) => [r.slot, r.file, r.bytes])).toEqual([
      ['first', 'u01.1.m4a', 1000],
      ['latest', 'u01.3.m4a', 1000],
    ]);
    expect(await store.uriOf(list[1]!)).toBe('file:///user-abcdef12/u01.3.m4a');
  });

  it('clear deletes that store folder only, and both tell the listeners', async () => {
    const f = fakes();
    let id: StoreId = 'primary';
    const store = createVoiceStore({ files: f.fs, repo: () => f.repo, storeId: () => id });
    let changes = 0;
    store.onChange(() => changes++);
    await store.keep('u01', 'blob:http://x/1', 1);
    id = 'user:abcdef12';
    await store.keep('u02', 'blob:http://x/2', 2);
    await store.clear('primary');
    expect([...f.files.keys()]).toEqual(['user-abcdef12/u02.2.webm']);
    expect(changes).toBe(3);
  });

  it('removeAll deletes the active store\'s recordings and their list, and leaves the other store alone', async () => {
    const f = fakes();
    let id: StoreId = 'user:abcdef12';
    const store = createVoiceStore({ files: f.fs, repo: () => f.repo, storeId: () => id });
    await store.keep('u02', 'blob:http://x/2', 2);
    id = 'primary';
    await store.keep('u01', 'blob:http://x/1', 1);
    let changes = 0;
    store.onChange(() => changes++);

    await store.removeAll();

    expect(await store.list()).toEqual([]);
    expect([...f.files.keys()]).toEqual(['user-abcdef12/u02.2.webm']);
    expect(changes).toBe(1);
  });

  it('a failed save keeps nothing', async () => {
    const f = fakes();
    const store = createVoiceStore({ files: { ...f.fs, save: async () => null }, repo: () => f.repo, storeId: () => 'primary' });
    await store.keep('u01', 'file:///x.m4a', 1);
    expect(f.kv.get(VOICE_RECORDINGS_KEY)).toBeUndefined();
  });

  it('is off where recordings cannot be kept (no IndexedDB in node)', async () => {
    expect(voiceStore.available()).toBe(false);
    await voiceStore.keep('u01', 'file:///x.m4a', 1);
    await voiceStore.clear('primary');
  });
});

describe('parseVoiceRecordings / voiceDirOf', () => {
  it('drops bad entries and path-like file names', () => {
    const ok = { unitId: 'u01', slot: 'first', file: 'u01.1.m4a', bytes: 1, recordedAt: 1 };
    expect(parseVoiceRecordings(JSON.stringify([ok, { ...ok, file: '../x' }, { ...ok, file: '..' }, { ...ok, slot: 'x' }, 3]))).toEqual([ok]);
    expect(parseVoiceRecordings('{')).toEqual([]);
    expect(parseVoiceRecordings(null)).toEqual([]);
  });
  it('store folders', () => {
    expect(voiceDirOf('primary')).toBe('primary');
    expect(voiceDirOf('user:0f0e-aa11')).toBe('user-0f0e-aa11');
  });
});
