/**
 * Content store entry point. Metro resolves `./store` to `store.native.ts` (iOS/Android) or `store.web.ts` (web)
 * before this file; this one is what TypeScript (and non-Metro tooling) sees: the web no-ops, which have the same
 * API as the native store.
 */
export * from './store.web';
