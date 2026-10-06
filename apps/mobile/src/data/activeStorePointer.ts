/**
 * Pointer entry point. Metro resolves `./activeStorePointer` to `activeStorePointer.native.ts` (iOS/Android: a tiny file)
 * or `activeStorePointer.web.ts` (web: a localStorage key) before this file; this one is what TypeScript (and non-Metro
 * tooling) sees: the web version.
 */
export * from './activeStorePointer.web';
export type { ActiveStorePointer } from './activeStorePointerTypes';
