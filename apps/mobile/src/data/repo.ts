/**
 * Repo entry point. Metro resolves `./repo` to `repo.native.ts` (iOS/Android) or `repo.web.ts` (web)
 * before this file, and both re-export the types and `createRepo`. This file is what TypeScript (and
 * non-Metro tooling) sees: the shared types plus the localStorage implementation as a fallback.
 */
export * from './types';
export { createAccountRepo, createRepo } from './repo.web';
