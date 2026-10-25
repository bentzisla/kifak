import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { applyReleaseSigning } = require('./withReleaseSigning') as { applyReleaseSigning: (gradle: string) => string };
const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')) as {
  expo: { name: string; slug: string; scheme: string | string[]; plugins: unknown[]; ios: { bundleIdentifier: string }; android: { package: string } };
};

// The relevant part of the app/build.gradle that `expo prebuild` (Expo SDK 57) generates.
const TEMPLATE = `android {
    namespace 'com.bentzisla.kifak'
    defaultConfig {
        applicationId 'com.bentzisla.kifak'
        versionCode 1
        versionName "1.0.0"
    }
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'
            shrinkResources enableShrinkResources.toBoolean()
        }
    }
}
`;

describe('withReleaseSigning', () => {
  it('adds a release signing config read from the KIFAK_UPLOAD_* Gradle properties', () => {
    const out = applyReleaseSigning(TEMPLATE);
    const configs = out.slice(out.indexOf('signingConfigs {'), out.indexOf('buildTypes {'));
    expect(configs).toContain("storeFile file('debug.keystore')");
    expect(configs).toMatch(/release \{[\s\S]*storeFile file\(findProperty\('KIFAK_UPLOAD_STORE_FILE'\)\)/);
    for (const p of ['KIFAK_UPLOAD_STORE_PASSWORD', 'KIFAK_UPLOAD_KEY_ALIAS', 'KIFAK_UPLOAD_KEY_PASSWORD']) {
      expect(configs).toContain(`findProperty('${p}')`);
    }
  });

  it('signs release with the release key when configured and keeps debug signing for debug builds', () => {
    const out = applyReleaseSigning(TEMPLATE);
    const types = out.slice(out.indexOf('buildTypes {'));
    const debugType = types.slice(0, types.indexOf('release {'));
    const releaseType = types.slice(types.indexOf('release {'));
    expect(debugType).toContain('signingConfig signingConfigs.debug');
    expect(releaseType).toContain(
      "signingConfig findProperty('KIFAK_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
    expect(releaseType).not.toMatch(/signingConfig signingConfigs\.debug/);
  });

  it('is idempotent and never writes a key or password into the file', () => {
    const once = applyReleaseSigning(TEMPLATE);
    expect(applyReleaseSigning(once)).toBe(once);
    expect(once).not.toMatch(/\.jks|storePassword '(?!android')/);
  });

  it('fails loudly when the template changed shape', () => {
    expect(() => applyReleaseSigning('android { buildTypes { release { } } }')).toThrow(/signingConfigs/);
    const noRelease = TEMPLATE.replace(/release \{[\s\S]*?\n {8}\}/, '');
    expect(() => applyReleaseSigning(noRelease)).toThrow(/release build type/);
  });
});

describe('app identity (audit 2026-10-25, GAP-05)', () => {
  it('is Kifak, with no "duolingo" in any identifier', () => {
    const { expo } = appJson;
    expect(expo.name).toBe('כיפכ');
    expect(expo.slug).toBe('kifak');
    expect(expo.android.package).toBe('com.bentzisla.kifak');
    expect(expo.ios.bundleIdentifier).toBe('com.bentzisla.kifak');
    expect(JSON.stringify([expo.slug, expo.android.package, expo.ios.bundleIdentifier])).not.toMatch(/duolingo/i);
  });

  it('opens kifak:// links first and still opens old arabicduolingo:// invite links', () => {
    expect(appJson.expo.scheme).toEqual(['kifak', 'arabicduolingo']);
  });

  it('runs the release-signing plugin on prebuild', () => {
    expect(appJson.expo.plugins).toContain('./plugins/withReleaseSigning');
  });
});
