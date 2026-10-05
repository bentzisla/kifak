import { createHash } from 'node:crypto';

import { PackError, toHex, type PackIO } from '../update';

/**
 * Test double of the content store's platform layer: an in-memory file system plus a "server" (a map from URL to
 * bytes). Unknown URLs answer with the web app's index.html and status 200, like the real Worker's SPA fallback.
 * `failOn` makes chosen operations fail, to test what a crash or a dropped connection leaves behind.
 */
export class MemoryIO implements PackIO {
  readonly files = new Map<string, Uint8Array>();
  readonly server = new Map<string, Uint8Array>();
  /** URLs requested, in order. */
  readonly requests: string[] = [];
  /** Throws the returned error instead of doing the operation. `op` is e.g. 'fetch', 'move', 'writeText', 'writeBytes'. */
  failOn: (op: string, target: string) => Error | undefined = () => undefined;

  private check(op: string, target: string): void {
    const error = this.failOn(op, target);
    if (error) throw error;
  }

  /** Only the requests for packs and audio (not the manifest). */
  get fileRequests(): string[] {
    return this.requests.filter((u) => !u.endsWith('manifest.json'));
  }

  private serve(url: string): Uint8Array {
    this.requests.push(url);
    this.check('fetch', url);
    return this.server.get(url) ?? new TextEncoder().encode('<!doctype html><html></html>');
  }

  async fetchText(url: string): Promise<string> {
    return new TextDecoder().decode(this.serve(url));
  }
  async fetchBytes(url: string): Promise<Uint8Array> {
    return this.serve(url).slice();
  }
  async sha256Hex(bytes: Uint8Array): Promise<string> {
    return toHex(new Uint8Array(createHash('sha256').update(bytes).digest()));
  }
  async readText(path: string): Promise<string | undefined> {
    const bytes = this.files.get(path);
    return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
  }
  async readBytes(path: string): Promise<Uint8Array | undefined> {
    return this.files.get(path)?.slice();
  }
  async size(path: string): Promise<number | undefined> {
    return this.files.get(path)?.length;
  }
  async writeText(path: string, text: string): Promise<void> {
    this.check('writeText', path);
    this.files.set(path, new TextEncoder().encode(text));
  }
  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    this.check('writeBytes', path);
    this.files.set(path, bytes.slice());
  }
  async move(from: string, to: string): Promise<void> {
    this.check('move', to);
    const bytes = this.files.get(from);
    if (bytes === undefined) throw new Error(`move: ${from} does not exist`);
    this.files.delete(from);
    this.files.set(to, bytes);
  }
  async remove(path: string): Promise<void> {
    this.files.delete(path);
  }
  async list(dir: string): Promise<string[]> {
    const prefix = dir === '' ? '' : `${dir}/`;
    return [...this.files.keys()].filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/')).map((p) => p.slice(prefix.length));
  }

  /** File paths, sorted. */
  paths(): string[] {
    return [...this.files.keys()].sort();
  }
  json(path: string): unknown {
    return JSON.parse(new TextDecoder().decode(this.files.get(path)!));
  }
}

export const networkError = () => new PackError('network', 'no connection');
