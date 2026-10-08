import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * The OS "reduce motion" setting: `null` until it is known (decorative motion should wait for the answer so it never
 * starts and then stops), then `true` / `false`. A failing lookup counts as `false`.
 */
export function useReduceMotion(): boolean | null {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const settle = (v: boolean) => {
      if (live) setReduce(v);
    };
    try {
      AccessibilityInfo.isReduceMotionEnabled().then(settle, () => settle(false));
    } catch {
      settle(false);
    }
    return () => {
      live = false;
    };
  }, []);
  return reduce;
}
