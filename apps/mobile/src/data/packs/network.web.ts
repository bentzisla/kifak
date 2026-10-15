import type { Connection } from './connection';

/** Web has no content downloads, so the connection never matters; same API as network.native.ts. */
export async function getConnection(): Promise<Connection> {
  return 'unmetered';
}

/** Web: nothing waits for a connection, so nothing listens. */
export function onConnectionChange(_callback: (connection: Connection) => void): () => void {
  return () => undefined;
}
