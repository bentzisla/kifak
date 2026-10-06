/**
 * "The network is back" entry point. Metro resolves `./networkBack` to `networkBack.native.ts` (iOS/Android) or
 * `networkBack.web.ts` (web) before this file; this one is what TypeScript (and non-Metro tooling) sees: the web version.
 */
export * from './networkBack.web';
