'use client';

import { availabilityText, type Priority, type Ticket, type UpdateTicketInput } from '@helpdesk/api';
import { Alert, Avatar, Button, Card, CardBody, CardHeader, Combobox, Dropdown, Field, MultiCombobox, type ComboOption } from '@helpdesk/ui';
import { UserRoundCheck } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { apiFieldErrors, errorMessage } from '@/lib/errors';
import { useAgents, useCategories, useContacts, useGroups, useStatuses, useTags } from '@/lib/queries';
import { PRIORITY_OPTIONS, statusOptions } from '@/components/tickets/list/options';
import { useTicketMutation } from './use-ticket-mutation';

interface Draft {
  requesterId: string;
  statusId: string;
  priority: Priority;
  groupId: string | null;
  assigneeId: string | null;
  categoryId: string | null;
  tags: string[];
  cc: string[];
}

const draftOf = (t: Ticket): Draft => ({
  requesterId: t.requester.id,
  statusId: t.status.id,
  priority: t.priority,
  groupId: t.group?.id ?? null,
  assigneeId: t.assignee?.id ?? null,
  categoryId: t.category?.id ?? null,
  tags: t.tags,
  cc: t.cc,
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Edits = Partial<Draft>;

const FIELD_LABELS: Record<keyof Draft, string> = {
  requesterId: 'Contact',
  statusId: 'Status',
  priority: 'Priority',
  groupId: 'Group',
  assigneeId: 'Agent',
  categoryId: 'Category',
  tags: 'Tags',
  cc: 'Cc',
};

/** Only edited fields that still differ from the live ticket are sent (an edit undone by hand sends nothing). */
function changes(edits: Edits, base: Draft): UpdateTicketInput {
  const out: Record<string, unknown> = {};
  (Object.keys(edits) as (keyof Draft)[]).forEach((k) => {
    if (!same(edits[k], base[k])) out[k] = edits[k];
  });
  return out as UpdateTicketInput;
}

/** Freshservice-style properties form: edit locally, then Update. */
export function PropertiesCard({ ticket }: { ticket: Ticket }) {
  const can = useCan();
  const me = useMe();
  const statuses = useStatuses();
  const groups = useGroups();
  const agents = useAgents();
  const categories = useCategories();
  const tags = useTags();
  const [contactQ, setContactQ] = useState('');
  const contacts = useContacts({ q: useDeferredValue(contactQ) || undefined });

  const base = useMemo(() => draftOf(ticket), [ticket]);
  /*
   * Only touched fields are held locally, with the server value they were edited from.
   * Untouched fields always show the live ticket (other agents' changes arrive in real time).
   */
  const [edits, setEdits] = useState<Edits>({});
  const [origin, setOrigin] = useState<Edits>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const draft: Draft = { ...base, ...edits };
  const pending = changes(edits, base);
  const dirty = Object.keys(pending).length > 0;
  // Fields someone else changed after this agent started editing them
  const conflicts = (Object.keys(pending) as (keyof Draft)[]).filter((k) => k in origin && !same(origin[k], base[k]));

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setEdits((e) => ({ ...e, [key]: value }));
    setOrigin((o) => (key in o ? o : { ...o, [key]: base[key] }));
  };
  const dropEdit = (key: keyof Draft) => {
    const without = (o: Edits) => {
      const next = { ...o };
      delete next[key];
      return next;
    };
    setEdits(without);
    setOrigin(without);
  };
  const keepMine = (key: keyof Draft) => setOrigin((o) => ({ ...o, [key]: base[key] }));
  const reset = () => {
    setEdits({});
    setOrigin({});
    setFieldErrors({});
    setFormError(null);
  };

  const update = useTicketMutation(ticket.id, (input: UpdateTicketInput) => api.tickets.update(ticket.id, input), {
    timer: true,
    success: `${ticket.displayId} updated`,
    // Errors show inside the card (next to the field, or as a message), not as a toast as well
    toastErrors: false,
    onSuccess: reset,
  });
  const pickup = useTicketMutation(ticket.id, () => api.tickets.update(ticket.id, { assigneeId: me.id }), { timer: true, success: 'Assigned to you' });

  const editable = can('tickets.edit') && !ticket.mergedInto;
  const canAssign = editable && can('tickets.assign');

  const agentOptions = useMemo<ComboOption[]>(() => {
    const group = groups.data?.find((g) => g.id === draft.groupId);
    return (agents.data ?? [])
      .filter((a) => a.active && (!group || group.agentIds.includes(a.id) || a.id === draft.assigneeId))
      .map((a) => ({
        value: a.id,
        label: a.name,
        description: `${a.roleName} · ${availabilityText(a)} · ${a.openTicketCount}/${a.maxOpenTickets} open`,
        leading: <Avatar name={a.name} size={22} status={a.availability} />,
      }));
  }, [agents.data, groups.data, draft.groupId, draft.assigneeId]);

  const contactOptions = useMemo<ComboOption[]>(() => {
    const list = contacts.data ?? [];
    const current = ticket.requesterDetail;
    const merged = list.some((c) => c.id === current.id) ? list : [current, ...list];
    return merged.map((c) => ({ value: c.id, label: c.name, description: [c.email, c.companyName].filter(Boolean).join(' · ') }));
  }, [contacts.data, ticket.requesterDetail]);

  const save = () => {
    setFormError(null);
    update.mutate(pending, {
      onError: (err) => {
        const fields = apiFieldErrors(err);
        setFieldErrors(fields);
        if (!Object.keys(fields).length) setFormError(errorMessage(err));
      },
    });
  };

  return (
    <Card id="ticket-properties" className="scroll-mt-28">
      <CardHeader
        title="Properties"
        description={dirty ? `${Object.keys(pending).length} unsaved change${Object.keys(pending).length > 1 ? 's' : ''}` : undefined}
      />
      <CardBody className="space-y-3.5">
        {conflicts.length > 0 && (
          <Alert tone="warning" title="Changed by someone else while you were editing">
            <ul className="mt-1 space-y-1.5">
              {conflicts.map((k) => (
                <li key={k} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{FIELD_LABELS[k]}</span>
                  <button type="button" className="font-semibold underline underline-offset-2" onClick={() => dropEdit(k)}>
                    Use latest
                  </button>
                  <button type="button" className="font-semibold underline underline-offset-2" onClick={() => keepMine(k)}>
                    Keep mine
                  </button>
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field label="Contact" error={fieldErrors.requesterId}>
          <Combobox
            options={contactOptions}
            value={draft.requesterId}
            onChange={(v) => v && set('requesterId', v)}
            onSearch={setContactQ}
            disabled={!editable}
          />
        </Field>
        <Field label="Status" error={fieldErrors.statusId}>
          <Dropdown
            options={statusOptions(statuses.data ?? [ticket.status])}
            value={draft.statusId}
            onChange={(v) => v && set('statusId', v)}
            disabled={!editable}
          />
        </Field>
        <Field label="Priority">
          <Dropdown<Priority> options={PRIORITY_OPTIONS} value={draft.priority} onChange={(v) => v && set('priority', v)} disabled={!editable} />
        </Field>
        <Field label="Group" error={fieldErrors.groupId}>
          <Combobox
            options={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
            value={draft.groupId}
            onChange={(v) => set('groupId', v)}
            clearable
            noneLabel="No group"
            disabled={!canAssign}
          />
        </Field>
        <Field
          label="Agent"
          error={fieldErrors.assigneeId}
          aside={
            editable && !ticket.assignee && !canAssign ? (
              <button
                type="button"
                onClick={() => pickup.mutate(undefined)}
                disabled={pickup.isPending}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
              >
                <UserRoundCheck aria-hidden className="size-3.5" />
                Assign to me
              </button>
            ) : undefined
          }
        >
          <Combobox
            options={agentOptions}
            value={draft.assigneeId}
            onChange={(v) => set('assigneeId', v)}
            clearable
            noneLabel="Unassigned"
            disabled={!canAssign}
          />
        </Field>
        <Field label="Category">
          <Combobox
            options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name, description: c.description ?? undefined }))}
            value={draft.categoryId}
            onChange={(v) => set('categoryId', v)}
            clearable
            noneLabel="No category"
            disabled={!editable}
          />
        </Field>
        <Field label="Tags" error={fieldErrors.tags}>
          <MultiCombobox
            options={(tags.data ?? []).map((t) => ({ value: t.name, label: t.name }))}
            values={draft.tags}
            onChange={(v) => set('tags', v)}
            creatable
            normaliseCreated={(t) => t.trim().toLowerCase().slice(0, 40) || null}
            createLabel={(t) => `Create tag “${t}”`}
            placeholder="Add tags"
            disabled={!editable}
          />
        </Field>
        <Field label="Cc" error={fieldErrors.cc ?? Object.entries(fieldErrors).find(([k]) => k.startsWith('cc.'))?.[1]}>
          <MultiCombobox
            options={[]}
            values={draft.cc}
            onChange={(v) => set('cc', v)}
            creatable
            normaliseCreated={(t) => (EMAIL.test(t.trim()) ? t.trim().toLowerCase() : null)}
            placeholder="Add email addresses"
            disabled={!editable}
          />
        </Field>
        {editable && (
          <div className="flex justify-end gap-2 pt-1">
            <Button size="sm" disabled={!dirty || update.isPending} onClick={reset}>
              Discard
            </Button>
            <Button size="sm" variant="primary" disabled={!dirty || conflicts.length > 0} loading={update.isPending} onClick={save}>
              Update
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
