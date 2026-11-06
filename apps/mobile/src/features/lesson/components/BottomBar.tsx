import { createContext, useContext, useId, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, space } from '@/ui';

/*
 * The lesson's fixed bottom bar as a slot (docs/plans/2026-10-ui-redesign.md §6, R7): an exercise renders its own actions
 * ("אמרתי נכון", "לנסות שוב", "לא יכול לדבר עכשיו", …) inside `<BarSlot>` and the player draws them in the bar, never
 * mid-screen. The slots live in a small store of their own: only `BarHost` re-renders when a slot changes, so an exercise
 * re-rendering its slot never re-renders itself (no update loop). `order` sorts the slots: 0 the main actions, 1 the quiet
 * links under them.
 */

type Slot = { id: string; order: number; node: ReactNode };

export type BarStore = {
  set: (slot: Slot) => void;
  remove: (id: string) => void;
  subscribe: (listener: () => void) => () => void;
  get: () => Slot[];
};

export function createBarStore(): BarStore {
  let slots: Slot[] = [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    // An update keeps the slot's place, so slots of the same order stay in the order they first appeared (mount order).
    set: (slot) => {
      const at = slots.findIndex((s) => s.id === slot.id);
      slots = at >= 0 ? slots.map((s, i) => (i === at ? slot : s)) : [...slots, slot];
      slots = [...slots].sort((a, b) => a.order - b.order);
      emit();
    },
    remove: (id) => {
      if (!slots.some((s) => s.id === id)) return;
      slots = slots.filter((s) => s.id !== id);
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => slots,
  };
}

const BarContext = createContext<BarStore | null>(null);

export function BarProvider({ store, children }: { store: BarStore; children: ReactNode }) {
  return <BarContext.Provider value={store}>{children}</BarContext.Provider>;
}

/** Renders its children in the lesson's bottom bar; outside a player (tests, previews) it renders them in place. */
export function BarSlot({ children, order = 0 }: { children: ReactNode; order?: number }) {
  const store = useContext(BarContext);
  const id = useId();
  // Every render hands the latest node (with the latest callbacks) to the bar.
  useLayoutEffect(() => {
    store?.set({ id, order, node: children });
  });
  useLayoutEffect(() => () => store?.remove(id), [store, id]);
  if (!store) return <>{children}</>;
  return null;
}

/**
 * The bar's content from the slots; nothing when no exercise fills it. `wrap` draws the bar itself around them; `only`
 * picks the main actions (order 0) or the links (order ≥ 1), so a player's own button can sit between them. The links sit
 * side by side under the buttons; `extraLinks` (the player's own "לא יודע/ת") comes first among them.
 */
export function BarHost({ wrap, only, extraLinks }: { wrap?: (content: ReactNode) => ReactNode; only?: 'main' | 'links'; extraLinks?: ReactNode }) {
  const store = useContext(BarContext);
  const empty = useMemo<Slot[]>(() => [], []);
  const all = useSyncExternalStore(store?.subscribe ?? noop, store?.get ?? (() => empty));
  const main = only === 'links' ? [] : all.filter((s) => s.order === 0);
  const links = only === 'main' ? [] : all.filter((s) => s.order >= 1);
  const showLinks = links.length > 0 || (only !== 'main' && !!extraLinks);
  if (main.length === 0 && !showLinks) return null;
  const content = (
    <View style={{ gap: space.s2 }}>
      {main.map((s) => (
        <View key={s.id}>{s.node}</View>
      ))}
      {showLinks ? (
        // Two quiet actions sit at the two ends of the line, as the mockup's `.gtwo`; one stays centred.
        <View style={[styles.links, links.length + (extraLinks && only !== 'main' ? 1 : 0) > 1 && styles.linksSpread]}>
          {extraLinks}
          {links.map((s) => (
            <View key={s.id}>{s.node}</View>
          ))}
        </View>
      ) : null}
    </View>
  );
  return <>{wrap ? wrap(content) : content}</>;
}

/*
 * The same slot for the top of the exercise, between the lesson header and the scrolling body: what an exercise renders
 * inside `<TopSlot>` stays on screen while its content scrolls (the dialogue's chat header with "שורה n מתוך m", Ben's report
 * 2026-10-24: after several messages the line count scrolled out of view). Its own store, so the bottom bar never sees it.
 */
const TopContext = createContext<BarStore | null>(null);

export function TopProvider({ store, children }: { store: BarStore; children: ReactNode }) {
  return <TopContext.Provider value={store}>{children}</TopContext.Provider>;
}

/** Renders its children pinned above the lesson's scrolling body; outside a player (tests, previews) in place. */
export function TopSlot({ children }: { children: ReactNode }) {
  const store = useContext(TopContext);
  const id = useId();
  useLayoutEffect(() => {
    store?.set({ id, order: 0, node: children });
  });
  useLayoutEffect(() => () => store?.remove(id), [store, id]);
  if (!store) return <>{children}</>;
  return null;
}

/** The pinned top content from the slots; nothing when no exercise fills it. `wrap` draws the frame around it. */
export function TopHost({ wrap }: { wrap: (content: ReactNode) => ReactNode }) {
  const store = useContext(TopContext);
  const empty = useMemo<Slot[]>(() => [], []);
  const all = useSyncExternalStore(store?.subscribe ?? noop, store?.get ?? (() => empty));
  if (all.length === 0) return null;
  return (
    <>
      {wrap(
        all.map((s) => (
          <View key={s.id}>{s.node}</View>
        )),
      )}
    </>
  );
}

/** A quiet text action of the bar ("לא יכול/ה לדבר עכשיו", "לא יודע/ת"): one style for all of them. */
export function BarLink({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={styles.link}>
      <AppText variant="heSmall" color="primary" maxFontSizeMultiplier={1.4}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** `BarLink` placed in the bar from inside an exercise. */
export function BarSlotLink(props: { label: string; onPress: () => void; testID: string }) {
  return (
    <BarSlot order={1}>
      <BarLink {...props} />
    </BarSlot>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.s6 },
  linksSpread: { justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.s3 },
});

function noop() {
  return () => undefined;
}
