/**
 * Google sign-in entry point. Metro resolves `./google` to `google.native.ts` (iOS/Android) or `google.web.ts` (web)
 * before this file; this one is what TypeScript (and non-Metro tooling) sees. Keep the exports of all three in step.
 */
export * from './google.web';
