import { afterEach, describe, expect, it } from 'vitest';

import { arabicFaceStore } from './arabicFace.web';
import { ARABIC_FACE_SCALE, parseArabicFace } from './arabicFaceCore';

describe('parseArabicFace', () => {
  it('reads the stored face and falls back to Noto Naskh', () => {
    expect(parseArabicFace('scheherazade')).toBe('scheherazade');
    expect(parseArabicFace(' scheherazade\n')).toBe('scheherazade');
    expect(parseArabicFace('naskh')).toBe('naskh');
    expect(parseArabicFace(null)).toBe('naskh');
    expect(parseArabicFace('amiri')).toBe('naskh');
  });

  it('only enlarges Scheherazade New', () => {
    expect(ARABIC_FACE_SCALE.naskh).toBe(1);
    expect(ARABIC_FACE_SCALE.scheherazade).toBeGreaterThan(1);
  });
});

describe('arabicFaceStore (web)', () => {
  const g = globalThis as { localStorage?: Storage };
  afterEach(() => {
    delete g.localStorage;
  });

  it('keeps the choice in memory when there is no localStorage', async () => {
    delete g.localStorage;
    await arabicFaceStore.write('scheherazade');
    expect(await arabicFaceStore.read()).toBe('scheherazade');
  });

  it('writes one device-level key', async () => {
    const data = new Map<string, string>();
    g.localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    } as unknown as Storage;
    await arabicFaceStore.write('naskh');
    expect(data.get('device.arabic_face')).toBe('naskh');
    expect(await arabicFaceStore.read()).toBe('naskh');
  });
});
