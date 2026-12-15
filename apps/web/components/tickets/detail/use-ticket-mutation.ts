'use client';

import { queryKeys, type ID } from '@helpdesk/api';
import type { QueryKey } from '@tanstack/react-query';
import { useApiMutation } from '@/lib/queries';

/** Keys to refresh after any change to a ticket (detail covers conversation, activity and time). */
export const ticketKeys = (id: ID): QueryKey[] => [queryKeys.tickets.detail(id), queryKeys.tickets.lists()];

/** useApiMutation that refreshes the ticket, its lists and optionally the agent timer. */
export function useTicketMutation<TInput, TResult>(
  id: ID,
  fn: (input: TInput) => Promise<TResult>,
  options: Parameters<typeof useApiMutation<TInput, TResult>>[1] & { timer?: boolean } = {},
) {
  const { timer, invalidate = [], ...rest } = options;
  return useApiMutation(fn, {
    ...rest,
    invalidate: [...ticketKeys(id), ...invalidate, ...(timer ? [queryKeys.timer] : [])],
  });
}
