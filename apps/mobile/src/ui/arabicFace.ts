/**
 * Arabic-face storage entry point. Metro resolves `./arabicFace` to `arabicFace.native.ts` (iOS/Android: a tiny file) or
 * `arabicFace.web.ts` (web: a localStorage key) before this file; this one is what TypeScript and vitest see: the web
 * version.
 */
export * from './arabicFace.web';
