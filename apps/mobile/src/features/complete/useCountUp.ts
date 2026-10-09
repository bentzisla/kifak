import { useEffect, useState } from 'react';

import { useReduceMotion } from '@/ui';

import { countUpValue } from './countUp';

/** The whole number to show while `target` counts up from 0 (see `countUpValue`); `target` itself under reduce-motion. */
export function useCountUp(target: number): number {
  const reduce = useReduceMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (reduce === null) return;
    if (reduce) {
      setValue(target);
      return;
    }
    let raf = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const v = countUpValue(target, now - start);
      setValue(v);
      if (v < target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduce, target]);

  // Under reduce-motion the final number from the first frame, so it never shows "+0" and jumps.
  return reduce ? target : value;
}
