import Constants from 'expo-constants';

import { appVersion } from '../changelog';
import { bundledUnitIds } from '../content';
import { bundledSlots } from './baseline';
import { normalizeBaseUrl } from './manifest';
import { loadClipKeys, loadInventory, loadLocal, PackError, runRemoveUnit, runUpdate, toHex, type PackIO } from './update';
import type { LocalContent, UpdateOptions, UpdateSummary } from './types';

/*
 * Content store on iOS and Android (ADR 0007 §4). Downloaded packs live in `documentDirectory/content/`, the layout
 * is documented in update.ts. All logic is in update.ts / manifest.ts / audioIndex.ts (tested in vitest); this file
 * is the expo-file-system, expo-crypto and fetch adapter plus the module state (clip keys, one update at a time).
 *
 * The two native modules are loaded on first use and every entry point catches, so a build without them (an old
 * dev client) or a storage error leaves the app on the bundled content instead of failing at startup.
 */

/** `expo.extra.apiBaseUrl` in app.json. Empty (the default): downloading is disabled and the app is fully bundled. */
const baseUrl = normalizeBaseUrl(Constants.expoConfig?.extra?.apiBaseUrl);

type FileSystem = typeof import('expo-file-system');
type Crypto = typeof import('expo-crypto');

const MANIFEST_TIMEOUT_MS = 20_000;
/** Pack downloads: 30 s plus time for the size at a minimum of 10 kB/s. */
const packTimeoutMs = (size: number | undefined) => 30_000 + Math.ceil((size ?? 0) / 10);

async function http<T>(url: string, timeoutMs: number, read: (response: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetch(url, { signal: controller.signal });
    } catch (e) {
      throw new PackError('network', `${url}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!response.ok) throw new PackError('server', `${url}: HTTP ${response.status}`);
    try {
      return await read(response);
    } catch (e) {
      // the connection dropped or timed out while the body was coming in
      throw new PackError('network', `${url}: ${e instanceof Error ? e.message : String(e)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

function createNativeIO(): PackIO {
  const fs = require('expo-file-system') as FileSystem;
  const crypto = require('expo-crypto') as Crypto;
  const root = new fs.Directory(fs.Paths.document, 'content');
  const dirAt = (path: string) => (path === '' ? root : new fs.Directory(root, ...path.split('/')));
  const fileAt = (path: string) => new fs.File(root, ...path.split('/'));
  const ensureParent = (file: InstanceType<FileSystem['File']>) => {
    const dir = file.parentDirectory;
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  };
  // A subarray of a bigger buffer (a clip inside an audio bundle) is copied: the native writers take the whole buffer.
  const standalone = (bytes: Uint8Array): Uint8Array => (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice());

  return {
    fetchText: (url) => http(url, MANIFEST_TIMEOUT_MS, (r) => r.text()),
    fetchBytes: (url, expectedSize) => http(url, packTimeoutMs(expectedSize), async (r) => new Uint8Array(await r.arrayBuffer())),
    sha256Hex: async (bytes) => toHex(new Uint8Array(await crypto.digest(crypto.CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>))),
    async readText(path) {
      const file = fileAt(path);
      return file.exists ? file.text() : undefined;
    },
    async readBytes(path) {
      const file = fileAt(path);
      return file.exists ? file.bytes() : undefined;
    },
    async size(path) {
      const file = fileAt(path);
      return file.exists ? file.size : undefined;
    },
    async writeText(path, text) {
      const file = fileAt(path);
      ensureParent(file);
      file.write(text);
    },
    async writeBytes(path, bytes) {
      const file = fileAt(path);
      ensureParent(file);
      file.write(standalone(bytes));
    },
    async move(from, to) {
      const destination = fileAt(to);
      ensureParent(destination);
      await fileAt(from).move(destination, { overwrite: true });
    },
    async remove(path) {
      const file = fileAt(path);
      if (file.exists) file.delete();
    },
    async list(dir) {
      const directory = dirAt(dir);
      if (!directory.exists) return [];
      return directory
        .list()
        .filter((entry): entry is InstanceType<FileSystem['File']> => entry instanceof fs.File)
        .map((file) => file.name);
    },
  };
}

let io: PackIO | undefined;
const getIO = (): PackIO => (io ??= createNativeIO());

/** ttsKeys with a downloaded clip, from the last `loadLocalPacks` / successful `updatePacks`. */
let clipKeys = new Set<string>();

/** Updates and loads run one at a time, so a load never sees a half-finished update. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

const warned = new Set<string>();
function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[content] ${message}`);
}

/**
 * The downloaded content on disk: the applied manifest, its packs and the clip keys. Never throws. Anything
 * missing or corrupt means ALL downloaded packs are ignored (logged once) and the app stays on the bundled content.
 */
export function loadLocalPacks(): Promise<LocalContent> {
  return serial(async () => {
    try {
      const local = await loadLocal(getIO(), appVersion, new Set(bundledUnitIds));
      clipKeys = local.clipKeys;
      if (local.problems.length > 0) warnOnce('load', `ignoring the downloaded content: ${local.problems.join('; ')}`);
      return local;
    } catch (e) {
      warnOnce('load', `ignoring the downloaded content: ${e instanceof Error ? e.message : String(e)}`);
      return { units: [], applied: null, clipKeys: new Set<string>(), problems: [String(e)] };
    }
  });
}

/**
 * Fetches `manifest.json` and brings core, lexicon and the requested units (default: the units already downloaded
 * plus the units of the bundled course) up to date: only files whose hash differs are downloaded, each is verified
 * (size and SHA-256) and moved into place, and only when everything verified is the applied manifest replaced
 * (atomically). Any failure leaves the previous state intact. Never throws; `status: 'updated'` means the caller
 * should `loadLocalPacks()` and `applyPacks(...)` (boot.ts `refreshContentInBackground` does).
 */
export function updatePacks(options: UpdateOptions = {}): Promise<UpdateSummary> {
  return serial(async () => {
    if (baseUrl === '') {
      return { status: 'skipped', error: 'disabled', message: 'no apiBaseUrl is configured', downloaded: [], downloadedBytes: 0, units: [], removed: 0 };
    }
    try {
      const summary = await runUpdate({ io: getIO(), baseUrl, baseline: bundledSlots(), appVersion }, options);
      if (summary.status === 'updated') clipKeys = await loadClipKeys(getIO());
      return summary;
    } catch (e) {
      return { status: 'failed', error: 'storage', message: e instanceof Error ? e.message : String(e), downloaded: [], downloadedBytes: 0, units: [], removed: 0 };
    }
  });
}

/** Is downloading configured at all (`extra.apiBaseUrl`)? Without it the app is fully bundled and never touches the network. */
export function contentDownloadsEnabled(): boolean {
  return baseUrl !== '';
}

/**
 * Bytes on disk of each downloaded unit (pack plus audio bundle), by unit id; a unit that is only bundled is absent.
 * Reads the applied manifest and file sizes, not the packs themselves. Never throws.
 */
export function contentInventory(): Promise<Record<string, number>> {
  return serial(async () => {
    try {
      return await loadInventory(getIO());
    } catch {
      return {};
    }
  });
}

/**
 * Deletes a downloaded unit: its pack, its audio bundle and the clips no other unit needs (see `runRemoveUnit`). The
 * bundled copy, if the unit has one, is served again once the caller reloads (boot.ts `removeContentUnit` does).
 * Returns whether anything was deleted. Never throws.
 */
export function removeUnit(unitId: string): Promise<boolean> {
  return serial(async () => {
    try {
      const removed = await runRemoveUnit(getIO(), unitId);
      if (removed) clipKeys = await loadClipKeys(getIO());
      return removed;
    } catch (e) {
      warnOnce('remove', `could not remove ${unitId}: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  });
}

/** The `file://` URI of a downloaded clip (`documentDirectory/content/audio/<ttsKey>.mp3`), or undefined. */
export function localClipUri(key: string): string | undefined {
  if (!clipKeys.has(key)) return undefined;
  try {
    const fs = require('expo-file-system') as FileSystem;
    const file = new fs.File(fs.Paths.document, 'content', 'audio', `${key}.mp3`);
    return file.exists ? file.uri : undefined;
  } catch {
    return undefined;
  }
}
