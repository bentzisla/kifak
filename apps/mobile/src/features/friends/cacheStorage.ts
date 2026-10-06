/**
 * Storage entry point of the Friends cache. Metro resolves `./cacheStorage` to `cacheStorage.native.ts` (iOS/Android:
 * a JSON file in the document directory) or `cacheStorage.web.ts` (web: localStorage) before this file; this one is what
 * TypeScript (and non-Metro tooling) sees.
 */
export { cacheStorage } from './cacheStorage.web';
