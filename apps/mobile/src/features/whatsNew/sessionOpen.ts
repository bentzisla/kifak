import { useState } from 'react';

/** Open/closed for this JS session only. Not written to prefs or the device database. */
const sessionOpen = new Map<string, boolean>();

export function useSessionOpen(key: string, defaultOpen = true): [boolean, () => void] {
  const [open, setOpen] = useState(() => sessionOpen.get(key) ?? defaultOpen);
  const toggle = () => {
    setOpen((current) => {
      const next = !current;
      sessionOpen.set(key, next);
      return next;
    });
  };
  return [open, toggle];
}
