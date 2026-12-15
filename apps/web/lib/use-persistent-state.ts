'use client';

import { useCallback, useState } from 'react';

/** useState that remembers its value in localStorage for this browser (UI preferences only, never data). */
export function usePersistentState<T>(key: string, initial: T, valid: (value: unknown) => value is T) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed: unknown = raw === null ? null : JSON.parse(raw);
      return valid(parsed) ? parsed : initial;
    } catch {
      return initial;
    }
  });
  const update = useCallback(
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage can be full or blocked; the preference then lasts for this visit only
      }
    },
    [key],
  );
  return [value, update] as const;
}
