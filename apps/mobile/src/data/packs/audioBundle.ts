/**
 * The audio bundle container (`audio/<unitId>.<hash>.bin`: an index plus the unit's mp3 clips, keyed by `ttsKey`).
 *
 * The decoder is the one in tools/build-packs/src/audio-bundle.ts, imported rather than copied: that file is a pure
 * module (no Node APIs, no imports, no TextDecoder), so Metro bundles it as is and the writer and the reader cannot
 * drift apart. `audioBundle.test.ts` decodes real bundles built by the tool.
 */
export { AUDIO_BUNDLE_MAGIC, decodeAudioBundle } from '../../../../../tools/build-packs/src/audio-bundle';
