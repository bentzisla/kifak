/**
 * Connection reader entry point. Metro resolves `./network` to `network.native.ts` (iOS/Android) or `network.web.ts`
 * (web) before this file; this one is what TypeScript (and non-Metro tooling) sees: the web version.
 */
export * from './network.web';
