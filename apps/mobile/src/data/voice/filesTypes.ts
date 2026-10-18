/**
 * Where the learner's own recordings live (ADR 0016 §4): ON THE DEVICE ONLY, one folder per local store (`dir`, see
 * `voiceDirOf`). Never synced, never in a problem report or a client error, never in a content pack. Every method
 * never throws: a storage error loses a recording, nothing else.
 */
export interface VoiceFiles {
  /** False where recordings cannot be kept (web without IndexedDB, tests): the feature is off, with no UI. */
  available(): boolean;
  /** Copies the recorder's file at `sourceUri` to `dir/name`. Returns its size in bytes, or null when it could not be kept. */
  save(dir: string, name: string, sourceUri: string): Promise<number | null>;
  /** A URI the shared player can play for `dir/name`, or null when the file is gone. */
  playableUri(dir: string, name: string): Promise<string | null>;
  /** Deletes these files of `dir` (missing ones are ignored). */
  remove(dir: string, names: readonly string[]): Promise<void>;
  /** Deletes every recording of `dir`. */
  clear(dir: string): Promise<void>;
}
