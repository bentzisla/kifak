/**
 * The Arabic typeface comparison (docs/plans/2026-10-ui-redesign.md §9, decision 2): Ben compares Noto Naskh Arabic and
 * Scheherazade New on the phone and keeps one. The choice is a device setting (not synced, not a pref event): it only
 * decides which font file the alias families `ArabicUI_500` / `ArabicUI_700` load at startup. Remove this module and
 * the losing font when the comparison is over (open-items D8).
 */
export type ArabicFace = 'naskh' | 'scheherazade';

export const ARABIC_FACES: readonly ArabicFace[] = ['naskh', 'scheherazade'];

export const ARABIC_FACE_LABELS: Record<ArabicFace, string> = {
  naskh: 'נוטו נסח',
  scheherazade: 'שהרזאד',
};

/**
 * Size factor per face. Scheherazade New draws smaller letters at the same point size (small x-height), so its sizes
 * are raised to look as large as Noto Naskh; the line height grows with it, which keeps room for the harakat.
 */
export const ARABIC_FACE_SCALE: Record<ArabicFace, number> = {
  naskh: 1,
  scheherazade: 1.15,
};

/** Anything unknown or missing is the default face. */
export function parseArabicFace(raw: string | null | undefined): ArabicFace {
  return raw?.trim() === 'scheherazade' ? 'scheherazade' : 'naskh';
}

/** Device-level storage of the choice (a tiny file on native, a localStorage key on web). */
export interface ArabicFaceStore {
  /** The stored value, or null when nothing was written or it cannot be read. Never throws. */
  read(): Promise<string | null>;
  /** Persists the choice; throws when it cannot. */
  write(face: ArabicFace): Promise<void>;
}
