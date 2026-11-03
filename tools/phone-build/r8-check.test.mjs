import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keptClasses, missingClasses, REQUIRED } from './r8-check.mjs';

const keptAll = REQUIRED.map((r) => `${r.name} -> ${r.name}:\n    void <init>() -> <init>`).join('\n');

test('a class kept under its own name counts, a renamed or indented one does not', () => {
  const mapping = [
    '# compiler: R8',
    'a.b.Kept -> a.b.Kept:',
    '    int field -> a',
    'a.b.Renamed -> a.b.c:',
    '    a.b.Fake -> a.b.Fake:',
  ].join('\r\n');
  assert.deepEqual([...keptClasses(mapping)], ['a.b.Kept']);
});

test('every required class kept: nothing missing', () => {
  assert.deepEqual(missingClasses(keptAll), []);
});

test('the 1.9.87 build: the Play Services provider removed', () => {
  const mapping = keptAll
    .split('\n')
    .filter((l) => !l.startsWith('androidx.credentials.playservices.'))
    .join('\n');
  assert.deepEqual(
    missingClasses(mapping).map((m) => m.name),
    ['androidx.credentials.playservices.CredentialProviderPlayServicesImpl'],
  );
});

test('a renamed required class is missing', () => {
  const name = REQUIRED[0].name;
  const mapping = keptAll.replace(`${name} -> ${name}:`, `${name} -> a.a:`);
  assert.deepEqual(missingClasses(mapping).map((m) => m.name), [name]);
});
