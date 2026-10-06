import { describe, expect, it } from 'vitest';

import { indexedKeys, indexedUnits, keepUnitsOnly, parseClipIndex, selectGarbage, serializeClipIndex, withUnitClips, type ClipIndex } from './audioIndex';
import type { SlotState } from './types';

const entry = (file: string) => ({ file, size: 1, sha256: 'a'.repeat(64) });
const audio = (unit: string) => ({ ...entry(`audio/${unit}.0123456789abcdef.bin`), clips: 1 });

describe('clip index', () => {
  it('records which units need which clips and replaces a unit\'s set as a whole', () => {
    let index: ClipIndex = {};
    index = withUnitClips(index, 'u01', ['k1', 'k2']);
    index = withUnitClips(index, 'u02', ['k2', 'k3']);
    expect(index).toEqual({ k1: ['u01'], k2: ['u01', 'u02'], k3: ['u02'] });
    // u01's bundle is replaced by one without k1 and with k4
    index = withUnitClips(index, 'u01', ['k2', 'k4']);
    expect(index).toEqual({ k2: ['u01', 'u02'], k3: ['u02'], k4: ['u01'] });
  });

  it('forgets units that are no longer applied, and the clips only they needed', () => {
    const index: ClipIndex = { k1: ['u01'], k2: ['u01', 'u02'], k3: ['u02'] };
    expect(keepUnitsOnly(index, new Set(['u02']))).toEqual({ k2: ['u02'], k3: ['u02'] });
    expect(keepUnitsOnly(index, new Set())).toEqual({});
  });

  it('lists its units and keys', () => {
    const index: ClipIndex = { k1: ['u01'], k2: ['u01', 'u02'] };
    expect([...indexedUnits(index)].sort()).toEqual(['u01', 'u02']);
    expect([...indexedKeys(index)].sort()).toEqual(['k1', 'k2']);
  });

  it('round-trips through its file and survives garbage', () => {
    const index = withUnitClips(withUnitClips({}, 'u02', ['b', 'a']), 'u01', ['a']);
    expect(parseClipIndex(JSON.parse(serializeClipIndex(index)))).toEqual(index);
    expect(Object.keys(JSON.parse(serializeClipIndex(index)).clips)).toEqual(['a', 'b']);
    for (const bad of [null, 'x', [], {}, { format: 2, clips: { a: ['u01'] } }, { format: 1 }, { format: 1, clips: [] }]) expect(parseClipIndex(bad)).toEqual({});
    expect(parseClipIndex({ format: 1, clips: { ok: ['u01', 'u01', 7], '../evil': ['u01'], empty: [], notList: 'u01' } })).toEqual({ ok: ['u01'] });
  });
});

describe('selectGarbage', () => {
  const applied: SlotState = {
    core: entry('core.aaaaaaaaaaaaaaaa.json'),
    lexicon: entry('lexicon.bbbbbbbbbbbbbbbb.json'),
    units: { u02: entry('units/u02.2222222222222222.json') },
    audio: { u02: audio('u02') },
  };
  const index: ClipIndex = { k1: ['u02'], k2: ['u02', 'u05'], k3: ['u05'] }; // u05 is no longer applied

  it('keeps what the applied manifest references and deletes the rest', () => {
    const garbage = selectGarbage(applied, index, {
      root: ['manifest.json', 'audio-index.json', 'core.aaaaaaaaaaaaaaaa.json', 'core.0000000000000000.json', 'lexicon.bbbbbbbbbbbbbbbb.json', 'lexicon.1111111111111111.json'],
      units: ['u02.2222222222222222.json', 'u02.9999999999999999.json', 'u05.5555555555555555.json'],
      audio: ['k1.mp3', 'k2.mp3', 'k3.mp3', 'orphan.mp3', 'k1.mp3.part'],
    });
    expect(garbage).toEqual([
      'audio/k1.mp3.part',
      'audio/k3.mp3',
      'audio/orphan.mp3',
      'core.0000000000000000.json',
      'lexicon.1111111111111111.json',
      'units/u02.9999999999999999.json',
      'units/u05.5555555555555555.json',
    ]);
  });

  it('never touches manifest.json, audio-index.json or their temp files', () => {
    const garbage = selectGarbage({ units: {}, audio: {} }, {}, { root: ['manifest.json', 'manifest.json.tmp', 'audio-index.json', 'audio-index.json.tmp'], units: [], audio: [] });
    expect(garbage).toEqual([]);
  });

  it('keeps a clip while any applied unit needs it, deletes it when none does', () => {
    const both = selectGarbage({ units: {}, audio: { u01: audio('u01'), u02: audio('u02') } }, { k: ['u01', 'u02'] }, { root: [], units: [], audio: ['k.mp3'] });
    expect(both).toEqual([]);
    const oneLeft = selectGarbage({ units: {}, audio: { u02: audio('u02') } }, { k: ['u01', 'u02'] }, { root: [], units: [], audio: ['k.mp3'] });
    expect(oneLeft).toEqual([]);
    const none = selectGarbage({ units: {}, audio: {} }, { k: ['u01', 'u02'] }, { root: [], units: [], audio: ['k.mp3'] });
    expect(none).toEqual(['audio/k.mp3']);
  });

  it('deletes everything downloaded when nothing is applied', () => {
    const garbage = selectGarbage({ units: {}, audio: {} }, {}, { root: ['manifest.json', 'core.aaaaaaaaaaaaaaaa.json'], units: ['u01.1111111111111111.json'], audio: ['k.mp3'] });
    expect(garbage).toEqual(['audio/k.mp3', 'core.aaaaaaaaaaaaaaaa.json', 'units/u01.1111111111111111.json']);
  });
});
