// Expo config plugin: declares the hardware features the manifest implies as optional, so Google Play does not filter
// out phones, tablets, Chromebooks or XR headsets that lack them (Play Console rejected 1.10.61 on these two).
// Neither is declared by any library; Play derives them:
//   android.hardware.screen.portrait  from android:screenOrientation="portrait" (app.json "orientation": "portrait")
//   android.hardware.wifi             from ACCESS_WIFI_STATE (added by a library's manifest)
// An explicit <uses-feature android:required="false"> overrides the implied requirement. The app runs fine without
// either: it rotates nothing and needs only some network, not Wi-Fi in particular.
const { withAndroidManifest } = require('expo/config-plugins');

const OPTIONAL_FEATURES = ['android.hardware.screen.portrait', 'android.hardware.wifi'];

/**
 * Adds (or turns optional) a `<uses-feature android:required="false">` for each feature. Idempotent.
 * @param {{ manifest: Record<string, any> }} manifest the parsed AndroidManifest.xml (xml2js shape)
 */
function applyOptionalFeatures(manifest) {
  const root = manifest.manifest;
  const features = (root['uses-feature'] ??= []);
  for (const name of OPTIONAL_FEATURES) {
    const existing = features.find((f) => f.$?.['android:name'] === name);
    if (existing) existing.$['android:required'] = 'false';
    else features.push({ $: { 'android:name': name, 'android:required': 'false' } });
  }
  return manifest;
}

const withOptionalFeatures = (config) =>
  withAndroidManifest(config, (cfg) => {
    applyOptionalFeatures(cfg.modResults);
    return cfg;
  });

module.exports = withOptionalFeatures;
module.exports.applyOptionalFeatures = applyOptionalFeatures;
module.exports.OPTIONAL_FEATURES = OPTIONAL_FEATURES;
