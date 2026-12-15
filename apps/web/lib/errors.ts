import { ApiError, fieldErrors } from '@helpdesk/api';
import type { z } from 'zod';

/** Human message for any thrown value (API, network or unexpected). */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Field messages from a 422 response, for showing next to form fields. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fields : {};
}

/**
 * Validates a form with the shared schema before sending, so the agent sees the same messages the API would return.
 * Returns the parsed value, or the field errors.
 */
export function check<S extends z.ZodType>(schema: S, value: unknown): { ok: true; data: z.output<S> } | { ok: false; errors: Record<string, string> } {
  const result = schema.safeParse(value);
  return result.success ? { ok: true, data: result.data } : { ok: false, errors: fieldErrors(result.error) };
}
