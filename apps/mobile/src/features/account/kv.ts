/**
 * Key-value store entry point. Metro resolves `./kv` to `kv.native.ts` (iOS/Android: expo-secure-store) or
 * `kv.web.ts` (web: localStorage) before this file; this one is what TypeScript (and non-Metro tooling) sees.
 */
export { kv } from './kv.web';
