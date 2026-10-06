/** The device-level record of which local store is the active one (a few bytes: see `activeStorePointer.native.ts` / `.web.ts`). */
export interface ActiveStorePointer {
  /** The stored `StoreId` text, or null when nothing was written (or it cannot be read). Never throws. */
  read(): Promise<string | null>;
  /** Persists `value`; throws when it cannot, so a switch of store is not made in memory only. */
  write(value: string): Promise<void>;
}
