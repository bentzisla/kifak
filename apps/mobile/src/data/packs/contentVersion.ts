import manifestJson from '../../../../../generated/packs/manifest.json';

/**
 * Which content release this device is showing, as the content hash of the pack manifest (`contentVersion`, e.g.
 * `2eff5da8c37ece8c`). Problem reports carry it so a report can be tied to the content the learner actually had
 * (`course.version` is the course format version and never changes).
 *
 * `bundled` is the manifest written by the same `pnpm build-content` run as the bundled course; `applied` is the
 * `contentVersion` of the remote manifest the downloaded packs were applied from, set by `bootContent` only while
 * downloaded packs are in use.
 * Packs built for an older app than the running one are not in use (ignored at load), so the bundled version is reported.
 */
export function selectContentVersion(args: { bundled?: unknown; applied?: unknown }): string | undefined {
  const usable = (v: unknown): v is string => typeof v === 'string' && v !== '';
  if (usable(args.applied)) return args.applied;
  return usable(args.bundled) ? args.bundled : undefined;
}

const bundledContentVersion: unknown = (manifestJson as { contentVersion?: unknown }).contentVersion;

let appliedContentVersion: string | undefined;

/** `bootContent` calls this after every apply: the applied manifest's version when downloaded packs are in use, else `undefined`. */
export function setAppliedContentVersion(version: string | undefined): void {
  appliedContentVersion = version;
}

/** The content hash of what the learner has now: the downloaded packs' when in use, else the bundled one. */
export function currentContentVersion(): string | undefined {
  return selectContentVersion({ bundled: bundledContentVersion, applied: appliedContentVersion });
}
