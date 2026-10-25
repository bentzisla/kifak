// Expo config plugin: signs Android release builds with the Kifak release key instead of the public debug keystore
// (audit 2026-10-25, SEC-06 / OPS-09). `expo prebuild --clean` regenerates android/, so the signing config is injected
// here on every prebuild.
//
// The key never enters the repo. Gradle reads four properties, normally from the user-level
// %USERPROFILE%\.gradle\gradle.properties (it survives prebuild and applies to every worktree):
//   KIFAK_UPLOAD_STORE_FILE      absolute path of the keystore (.jks)
//   KIFAK_UPLOAD_KEY_ALIAS       key alias (kifak)
//   KIFAK_UPLOAD_STORE_PASSWORD  keystore password
//   KIFAK_UPLOAD_KEY_PASSWORD    key password
// Without KIFAK_UPLOAD_STORE_FILE a release build falls back to the debug key, so other machines and CI still build.
// apps/mobile/AUTH-SETUP.md has the key's backup location and what changes in Google Cloud.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = 'KIFAK_UPLOAD_STORE_FILE';

const RELEASE_SIGNING_CONFIG = `
        release {
            // Kifak release key (apps/mobile/plugins/withReleaseSigning.js); empty when the properties are missing.
            if (findProperty('KIFAK_UPLOAD_STORE_FILE')) {
                storeFile file(findProperty('KIFAK_UPLOAD_STORE_FILE'))
                storePassword findProperty('KIFAK_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('KIFAK_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('KIFAK_UPLOAD_KEY_PASSWORD')
            }
        }`;

const RELEASE_SIGNING_CHOICE =
  "signingConfig findProperty('KIFAK_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug";

/**
 * Rewrites the generated app/build.gradle: adds `signingConfigs.release` after the debug one and makes the release build
 * type use it when the properties are set. Idempotent. Throws when the template no longer has the expected shape, so a
 * changed Expo template fails the prebuild loudly instead of shipping debug-signed builds.
 * @param {string} gradle
 * @returns {string}
 */
function applyReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  const debugConfig = /(signingConfigs\s*\{\s*debug\s*\{[^{}]*\})/;
  if (!debugConfig.test(gradle)) throw new Error('withReleaseSigning: no signingConfigs { debug { … } } block in app/build.gradle');
  let out = gradle.replace(debugConfig, `$1${RELEASE_SIGNING_CONFIG}`);
  const releaseType = /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (!releaseType.test(out)) throw new Error('withReleaseSigning: no release build type using signingConfigs.debug in app/build.gradle');
  out = out.replace(releaseType, `$1${RELEASE_SIGNING_CHOICE}`);
  return out;
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') throw new Error('withReleaseSigning: app/build.gradle is not Groovy');
    cfg.modResults.contents = applyReleaseSigning(cfg.modResults.contents);
    return cfg;
  });

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
