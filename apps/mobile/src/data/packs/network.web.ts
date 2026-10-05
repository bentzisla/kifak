import type { Connection } from './connection';

/** Web has no content downloads, so the connection never matters; same API as network.native.ts. */
export async function getConnection(): Promise<Connection> {
  return 'unmetered';
}
