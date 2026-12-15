'use client';

import type { CannedResponse, Ticket } from '@helpdesk/api';
import { Button, cn, Drawer } from '@helpdesk/ui';
import { WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { SaveError } from '@/components/common/bits';
import { MacroActionChips } from '@/components/canned/macro-actions';
import { api } from '@/lib/api';
import { useTicketMutation } from './use-ticket-mutation';

/**
 * Apply a macro that has no reply text (it only changes the ticket). Macros with reply text are applied
 * from the reply editor, where the agent reviews the text before sending.
 */
export function MacroDialog({ ticket, macros, onClose }: { ticket: Ticket; macros: CannedResponse[]; onClose: () => void }) {
  const [chosen, setChosen] = useState<string | null>(macros[0]?.id ?? null);
  const macro = macros.find((m) => m.id === chosen) ?? null;
  const apply = useTicketMutation(ticket.id, (m: CannedResponse) => api.tickets.applyMacro(ticket.id, m.id), {
    timer: true,
    success: `${macro?.title ?? 'Macro'} applied to ${ticket.displayId}`,
    toastErrors: false,
    onSuccess: onClose,
  });

  return (
    <Drawer
      open
      variant="modal"
      onClose={onClose}
      busy={apply.isPending}
      title={`Apply a macro to ${ticket.displayId}`}
      description="Runs the macro’s actions on this ticket. Everything is applied, or nothing if a step is not allowed."
      onSubmit={() => macro && apply.mutate(macro)}
      footer={
        <>
          <Button onClick={onClose} disabled={apply.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={<WandSparkles />} loading={apply.isPending} disabled={!macro}>
            Apply macro
          </Button>
        </>
      }
    >
      <SaveError error={apply.error} />
      <div role="radiogroup" aria-label="Macros" className="grid gap-2">
        {macros.map((m) => {
          const selected = m.id === chosen;
          return (
            <label
              key={m.id}
              className={cn(
                'flex cursor-pointer gap-3 rounded-lg border px-3.5 py-3 transition',
                selected
                  ? 'border-primary bg-primary-50/60 shadow-[inset_0_0_0_1px_var(--color-primary)]'
                  : 'border-line hover:border-field-hover hover:bg-hover',
              )}
            >
              <input
                type="radio"
                name="macro"
                value={m.id}
                checked={selected}
                onChange={() => {
                  setChosen(m.id);
                  apply.reset();
                }}
                className="mt-1 size-4 accent-[var(--color-primary)]"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-heading">{m.title}</span>
                  <span className="font-mono text-[12px] text-primary">/{m.shortcut}</span>
                </span>
                <MacroActionChips actions={m.actions} className="mt-1.5" />
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-4 text-[12px] text-muted">Macros with reply text are applied from the reply editor: pick them with “/” or Canned response.</p>
    </Drawer>
  );
}
