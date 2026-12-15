'use client';

import {
  cannedResponseSchema,
  PLACEHOLDERS,
  queryKeys,
  renderTemplate,
  type CannedAction,
  type CannedResponse,
  type CannedResponseInput,
  type CannedScope,
  type ID,
  type PlaceholderKey,
} from '@helpdesk/api';
import { Button, Combobox, Drawer, Field, Input, Dropdown, Textarea } from '@helpdesk/ui';
import { useRef } from 'react';
import { FormGrid, FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { useApiMutation, useCompanies, useGroups } from '@/lib/queries';
import { ActionsEditor } from './macro-actions';

export const SCOPE_LABELS: Record<CannedScope, string> = {
  personal: 'Personal',
  group: 'Group',
  company: 'Client',
  global: 'Global',
};

const SCOPE_HINTS: Record<CannedScope, string> = {
  personal: 'Only you can see and use it.',
  group: 'Everyone in the chosen group can use it.',
  company: 'Suggested on tickets from the chosen client company.',
  global: 'Every agent can use it.',
};

interface CannedForm {
  title: string;
  shortcut: string;
  body: string;
  actions: CannedAction[];
  scope: CannedScope;
  groupId: ID | null;
  companyId: ID | null;
}

export function CannedDrawer({ item, onClose }: { item: CannedResponse | null; onClose: () => void }) {
  const me = useMe();
  const can = useCan();
  const shared = can('canned.manage_shared');
  const groups = useGroups();
  const companies = useCompanies();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const form = useFormState<CannedForm>({
    title: item?.title ?? '',
    shortcut: item?.shortcut ?? '',
    body: item?.body ?? '',
    actions: item?.actions ?? [],
    scope: item?.scope ?? 'personal',
    groupId: item?.groupId ?? null,
    companyId: item?.companyId ?? null,
  });
  const { values: v, set } = form;
  const isMacro = v.actions.length > 0;
  const setActions = (next: CannedAction[]) => {
    set('actions', next);
    // Row errors are keyed by position, so they no longer line up after an edit
    form.setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('actions') && k !== 'body')));
  };

  const save = useApiMutation((input: CannedResponseInput) => (item ? api.canned.update(item.id, input) : api.canned.create(input)), {
    invalidate: [queryKeys.canned],
    success: (c) => `${c.actions.length ? 'Macro' : 'Canned response'} /${c.shortcut} ${item ? 'updated' : 'created'}`,
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);

  // Admins pick any group; others only the groups they belong to
  const groupOptions = (groups.data ?? []).filter((g) => can('admin.groups') || me.groupIds.includes(g.id)).map((g) => ({ value: g.id, label: g.name }));

  const insertPlaceholder = (key: PlaceholderKey) => {
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    const start = el?.selectionStart ?? v.body.length;
    const end = el?.selectionEnd ?? v.body.length;
    set('body', v.body.slice(0, start) + token + v.body.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const onSubmit = () => {
    const data = form.validate(cannedResponseSchema, {
      ...v,
      groupId: v.scope === 'group' ? v.groupId : null,
      companyId: v.scope === 'company' ? v.companyId : null,
    });
    if (data) save.mutate(data);
  };

  const preview = renderTemplate(v.body, {
    'contact.name': 'Ahmed Saleh',
    'contact.first_name': 'Ahmed',
    'company.name': 'Atlas Logistics',
    'ticket.id': 'TKT-10421',
    'ticket.subject': 'Outlook keeps asking for a password',
    'agent.name': me.name,
    'agent.first_name': me.name.split(' ')[0],
  });

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      title={item ? (isMacro ? 'Edit macro' : 'Edit canned response') : isMacro ? 'New macro' : 'New canned response'}
      description="Type its shortcut after “/” in the reply editor to insert it. Add actions to make it a macro."
      onSubmit={onSubmit}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {item ? 'Save changes' : isMacro ? 'Create macro' : 'Create response'}
          </Button>
        </>
      }
    >
      <SaveError error={save.error} />
      <FormSection title="Response">
        <FormGrid>
          <Field label="Title" required error={errors.title}>
            <Input value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. VPN password reset" />
          </Field>
          <Field label="Shortcut" required hint="Letters, numbers, - and _" error={errors.shortcut}>
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-[13.5px] text-muted">
                /
              </span>
              <Input
                value={v.shortcut}
                onChange={(e) => set('shortcut', e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                className="pl-6 font-mono"
                placeholder="vpn-reset"
              />
            </div>
          </Field>
        </FormGrid>
        <Field
          label="Message"
          required={!isMacro}
          error={errors.body}
          hint={isMacro ? 'Optional for a macro. Leave it empty to only run the actions.' : undefined}
          aside={<span className="text-[11.5px] text-muted">Placeholders are filled in when inserted</span>}
        >
          <Textarea ref={bodyRef} value={v.body} onChange={(e) => set('body', e.target.value)} rows={isMacro && !v.body ? 3 : 8} />
        </Field>
        <div role="group" aria-label="Insert placeholder" className="flex flex-wrap gap-1.5">
          {(Object.keys(PLACEHOLDERS) as PlaceholderKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => insertPlaceholder(key)}
              title={PLACEHOLDERS[key]}
              className="rounded-md border border-field bg-surface px-2 py-1 font-mono text-[11.5px] text-ink-2 hover:border-primary/40 hover:bg-primary-50 hover:text-primary"
            >
              {`{{${key}}}`}
            </button>
          ))}
        </div>
        {/* A macro without reply text has nothing to preview */}
        {(v.body || !isMacro) && (
          <div>
            <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Preview</p>
            <div className="min-h-16 rounded-lg border border-line bg-subtle px-4 py-3 text-[13px] whitespace-pre-wrap text-ink">
              {preview || <span className="text-faint">Your message will appear here.</span>}
            </div>
          </div>
        )}
      </FormSection>
      <FormSection title="Actions" description="Ticket changes made when an agent applies it. The agent sees them and confirms first.">
        <ActionsEditor actions={v.actions} onChange={setActions} errors={errors} />
      </FormSection>
      <FormSection title="Who can use it">
        <Field
          label="Visibility"
          hint={shared ? SCOPE_HINTS[v.scope] : 'Sharing with a group, client or everyone needs the “Manage shared canned responses” privilege.'}
          error={errors.scope}
        >
          <Dropdown<CannedScope>
            options={(Object.keys(SCOPE_LABELS) as CannedScope[]).map((s) => ({
              value: s,
              label: SCOPE_LABELS[s],
              disabled: s !== 'personal' && !shared,
            }))}
            value={v.scope}
            onChange={(s) => s && set('scope', s)}
          />
        </Field>
        {v.scope === 'group' && (
          <Field label="Group" required error={errors.groupId}>
            <Combobox value={v.groupId} onChange={(id) => set('groupId', id)} options={groupOptions} placeholder="Choose a group" />
          </Field>
        )}
        {v.scope === 'company' && (
          <Field label="Client company" required error={errors.companyId}>
            <Combobox
              value={v.companyId}
              onChange={(id) => set('companyId', id)}
              options={(companies.data ?? []).map((c) => ({
                value: c.id,
                label: c.name,
              }))}
              placeholder="Choose a company"
            />
          </Field>
        )}
      </FormSection>
    </Drawer>
  );
}
