/**
 * Screenshot storage of the report queue. Metro resolves `./shots` to `shots.native.ts` (iOS/Android: files) or
 * `shots.web.ts` (web: memory) before this file; this one is what TypeScript and the node tests see: the web version.
 */
export * from './shots.web';
