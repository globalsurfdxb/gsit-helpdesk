'use client';

import { useCallback, useEffect, useState } from 'react';
import type { z } from 'zod';
import { apiFieldErrors, check } from '@/lib/errors';

/**
 * Local form state for drawers: values, client-side errors from the shared schema,
 * and server field errors (422/409) merged in for display.
 */
export function useFormState<T extends object>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      if (!((key as string) in e)) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  }, []);

  /** Validates with the schema; returns parsed data or null (and shows the errors). */
  const validate = <S extends z.ZodType>(schema: S, value: unknown = values): z.output<S> | null => {
    const result = check(schema, value);
    if (!result.ok) {
      setErrors(result.errors);
      return null;
    }
    setErrors({});
    return result.data;
  };

  return { values, set, setValues, errors, setErrors, validate };
}

/** Client errors win over server ones; server field messages fill the rest. */
export function mergeErrors(client: Record<string, string>, serverError: unknown): Record<string, string> {
  return { ...apiFieldErrors(serverError), ...client };
}

/** Value that settles `delay` ms after the last change (search boxes). */
export function useDebounced<T>(value: T, delay = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(id);
  }, [value, delay]);
  return settled;
}
