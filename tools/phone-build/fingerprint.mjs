// Prints the Android native fingerprint of an Expo app: what decides whether `expo prebuild --clean` is needed.
// Usage: node tools/phone-build/fingerprint.mjs <app dir> [--sources]
// Version fields, expo.extra and package.json scripts are skipped: a release bump, an API URL or the scripts prebuild
// rewrites do not change native code. The generated android/ and ios/ folders are ignored: they are prebuild's output,
// and the build edits them (versionCode, build dirs).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const appDir = resolve(process.argv[2] ?? 'apps/mobile');
const require = createRequire(resolve(appDir, 'package.json'));
const { createFingerprintAsync, SourceSkips } = require('@expo/fingerprint');

const fp = await createFingerprintAsync(appDir, {
  platforms: ['android'],
  ignorePaths: ['android', 'android/**/*', 'ios', 'ios/**/*'],
  sourceSkips: SourceSkips.ExpoConfigVersions | SourceSkips.ExpoConfigExtraSection | SourceSkips.PackageJsonScriptsAll,
});
if (process.argv.includes('--sources')) {
  for (const s of fp.sources) console.error(`${s.type} ${s.filePath ?? s.id ?? ''} ${(s.reasons ?? []).join(',')}`);
}
console.log(fp.hash);
