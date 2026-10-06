/*
 * React hooks shared by the friends screens: who may use friends right now, the viewer's local day, a ticking clock,
 * the course as the level and unit rules need it, and the "choose a handle first" gate.
 */
import { toLocalDay, type LevelSection } from '@app/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { course, deviceTimeZone, getUnit } from '@/data';

import { useAccountStore } from '../account';
import { useOnline } from '../account/useOnline';
import { plannedSectionsOf, type CourseIndex } from './display';
import { useFriendsStore } from './runtime';

export type FriendsMode =
  /** The account state has not been read yet. */
  | 'loading'
  /** No backend in this build. */
  | 'unavailable'
  /** A guest (or in the middle of signing in). */
  | 'signed-out'
  /** The session was refused: sign in again. */
  | 'expired'
  | 'signed-in';

/** What the friends screens do for the current account state; only `signed-in` ever makes a friends request. */
export function useFriendsAccess(): { mode: FriendsMode; userId: string | null } {
  const status = useAccountStore((s) => s.status);
  const initialized = useAccountStore((s) => s.initialized);
  const userId = useAccountStore((s) => s.user?.id ?? null);
  if (!initialized) return { mode: 'loading', userId: null };
  if (status === 'unavailable') return { mode: 'unavailable', userId: null };
  if (status === 'expired') return { mode: 'expired', userId };
  if (status === 'signed-in' && userId) return { mode: 'signed-in', userId };
  return { mode: 'signed-out', userId: null };
}

/** `Date.now()` that re-renders every `everyMs`, for "updated 2 minutes ago" and the day boundary. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

/** The viewer's local day (`YYYY-MM-DD`), kept current across midnight. */
export function useToday(): string {
  const now = useNow(60_000);
  return useMemo(() => toLocalDay(new Date(now), deviceTimeZone()), [now]);
}

export type CourseView = { index: CourseIndex; sections: LevelSection[] };

/** The course index and the planned lessons per section, for `unitInfoOf` and `friendLevel`. */
export function useCourseView(): CourseView {
  return useMemo(() => ({ index: course.course, sections: plannedSectionsOf(course.course, (id) => getUnit(id)?.lessonsData.length) }), []);
}

/** Enters the store for `userId` (reads the offline copy, no request) and returns whether actions must wait for a network. */
export function useFriendsSession(userId: string | null): { actionsDisabled: boolean } {
  const online = useOnline();
  const offline = useFriendsStore((s) => s.offline);
  useEffect(() => {
    if (userId) void useFriendsStore.getState().enter(userId);
  }, [userId]);
  return { actionsDisabled: !online || offline };
}

/**
 * The "choose a handle first" gate: `ask()` opens the handle sheet and resolves true once a handle was saved, false when
 * the sheet was dismissed. Give it to `followFlow` / `acceptInviteFlow`; render `props` on a `<HandleSheet />`.
 */
export function useHandleGate() {
  const [open, setOpen] = useState(false);
  const pending = useRef<((saved: boolean) => void) | null>(null);

  const finish = useCallback((saved: boolean) => {
    setOpen(false);
    pending.current?.(saved);
    pending.current = null;
  }, []);
  const ask = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        pending.current?.(false);
        pending.current = resolve;
        setOpen(true);
      }),
    [],
  );
  useEffect(
    () => () => {
      pending.current?.(false);
      pending.current = null;
    },
    [],
  );

  return { ask, sheetProps: { visible: open, onClose: () => finish(false), onSaved: () => finish(true) } };
}
