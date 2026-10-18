/**
 * Recordings storage entry point. Metro resolves `./files` to `files.native.ts` (iOS/Android: expo-file-system) or
 * `files.web.ts` (web: IndexedDB) before this file; this one is what TypeScript and the node tests see: the web version,
 * which is off where there is no IndexedDB.
 */
export * from './files.web';
