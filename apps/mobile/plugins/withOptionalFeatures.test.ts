import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

type Feature = { $: Record<string, string> };
type Manifest = { manifest: { $?: Record<string, string>; 'uses-feature'?: Feature[] } };

const require = createRequire(import.meta.url);
const { applyOptionalFeatures } = require('./withOptionalFeatures') as { applyOptionalFeatures: (m: Manifest) => Manifest };
const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')) as { expo: { plugins: unknown[] } };

const requiredOf = (m: Manifest, name: string) =>
  m.manifest['uses-feature']?.filter((f) => f.$['android:name'] === name).map((f) => f.$['android:required']);

describe('withOptionalFeatures', () => {
  it('declares the two features Play flagged as optional', () => {
    const m = applyOptionalFeatures({ manifest: { $: {} } });
    expect(requiredOf(m, 'android.hardware.screen.portrait')).toEqual(['false']);
    expect(requiredOf(m, 'android.hardware.wifi')).toEqual(['false']);
  });

  it('turns an existing required declaration optional and is idempotent', () => {
    const m: Manifest = { manifest: { 'uses-feature': [{ $: { 'android:name': 'android.hardware.wifi', 'android:required': 'true' } }] } };
    applyOptionalFeatures(applyOptionalFeatures(m));
    expect(requiredOf(m, 'android.hardware.wifi')).toEqual(['false']);
    expect(requiredOf(m, 'android.hardware.screen.portrait')).toEqual(['false']);
  });

  it('is registered in app.json', () => {
    expect(appJson.expo.plugins).toContain('./plugins/withOptionalFeatures');
  });
});
