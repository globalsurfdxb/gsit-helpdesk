'use client';

import {
  categorySchema,
  queryKeys,
  STATUS_CATEGORIES,
  STATUS_CATEGORY_LABELS,
  statusSchema,
  tagSchema,
  type Category,
  type CategoryInput,
  type StatusCategory,
  type StatusInput,
  type Tag,
  type TagInput,
  type TicketStatusDef,
} from '@helpdesk/api';
import { Badge, Button, Drawer, Field, Input, Dropdown, Textarea } from '@helpdesk/ui';
import type { ReactNode } from 'react';
import { SaveError, TonePicker } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';

/** Footer and shell shared by the three field drawers. */
function FieldDrawer({
  title,
  description,
  busy,
  onClose,
  onSubmit,
  submitLabel,
  children,
}: {
  title: string;
  description: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  children: ReactNode;
}) {
  return (
    <Drawer
      open
      onClose={onClose}
      busy={busy}
      title={title}
      description={description}
      onSubmit={onSubmit}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">{children}</div>
    </Drawer>
  );
}

const FIELD_KEYS = [queryKeys.fields.all, ['tickets']];

export function StatusDrawer({ status, onClose }: { status: TicketStatusDef | null; onClose: () => void }) {
  const form = useFormState<StatusInput>({ name: status?.name ?? '', category: status?.category ?? 'open', tone: status?.tone ?? 'blue' });
  const { values: v, set } = form;
  const save = useApiMutation((input: StatusInput) => (status ? api.fields.updateStatus(status.id, input) : api.fields.createStatus(input)), {
    invalidate: FIELD_KEYS,
    success: (s) => (status ? `${s.name} updated` : `${s.name} added`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);
  return (
    <FieldDrawer
      title={status ? `Edit ${status.name}` : 'New status'}
      description="Statuses map onto one of four behaviours, which drive SLA timers and reporting."
      busy={save.isPending}
      onClose={onClose}
      submitLabel={status ? 'Save changes' : 'Add status'}
      onSubmit={() => {
        const data = form.validate(statusSchema, v);
        if (data) save.mutate(data);
      }}
    >
      <SaveError error={save.error} />
      <Field label="Name" required error={errors.name}>
        <Input value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Awaiting parts" />
      </Field>
      <Field
        label="Behaves as"
        required
        error={errors.category}
        hint={status?.system ? 'Built-in statuses keep their behaviour.' : 'Pending statuses pause the resolution SLA; resolved and closed stop it.'}
      >
        <Dropdown<StatusCategory>
          options={STATUS_CATEGORIES.map((c) => ({ value: c, label: STATUS_CATEGORY_LABELS[c] }))}
          value={v.category}
          onChange={(c) => c && set('category', c)}
          disabled={status?.system}
        />
      </Field>
      <TonePicker value={v.tone} onChange={(t) => set('tone', t)} />
      <div>
        <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Preview</p>
        <Badge tone={v.tone} dot>
          {v.name || 'Status'}
        </Badge>
      </div>
    </FieldDrawer>
  );
}

export function CategoryDrawer({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const form = useFormState<{ name: string; description: string }>({ name: category?.name ?? '', description: category?.description ?? '' });
  const { values: v, set } = form;
  const save = useApiMutation((input: CategoryInput) => (category ? api.fields.updateCategory(category.id, input) : api.fields.createCategory(input)), {
    invalidate: FIELD_KEYS,
    success: (c) => (category ? `${c.name} updated` : `${c.name} added`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);
  return (
    <FieldDrawer
      title={category ? `Edit ${category.name}` : 'New category'}
      description="Categories describe what a ticket is about, for routing and reports."
      busy={save.isPending}
      onClose={onClose}
      submitLabel={category ? 'Save changes' : 'Add category'}
      onSubmit={() => {
        const data = form.validate(categorySchema, v);
        if (data) save.mutate(data);
      }}
    >
      <SaveError error={save.error} />
      <Field label="Name" required error={errors.name}>
        <Input value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Printers" />
      </Field>
      <Field label="Description" error={errors.description}>
        <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={3} />
      </Field>
    </FieldDrawer>
  );
}

export function TagDrawer({ tag, onClose }: { tag: Tag | null; onClose: () => void }) {
  const form = useFormState<TagInput>({ name: tag?.name ?? '', tone: tag?.tone ?? 'gray' });
  const { values: v, set } = form;
  const save = useApiMutation((input: TagInput) => (tag ? api.fields.updateTag(tag.id, input) : api.fields.createTag(input)), {
    invalidate: FIELD_KEYS,
    success: (t) => (tag ? `${t.name} updated` : `${t.name} added`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);
  return (
    <FieldDrawer
      title={tag ? `Edit ${tag.name}` : 'New tag'}
      description={
        tag && tag.usageCount > 0 ? `Renaming updates the ${tag.usageCount} ticket(s) that use this tag.` : 'Tags label tickets for filtering and saved views.'
      }
      busy={save.isPending}
      onClose={onClose}
      submitLabel={tag ? 'Save changes' : 'Add tag'}
      onSubmit={() => {
        const data = form.validate(tagSchema, v);
        if (data) save.mutate(data);
      }}
    >
      <SaveError error={save.error} />
      <Field label="Name" required error={errors.name}>
        <Input value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. hardware" />
      </Field>
      <TonePicker value={v.tone} onChange={(t) => set('tone', t)} />
      <div>
        <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Preview</p>
        <Badge tone={v.tone}>{v.name || 'tag'}</Badge>
      </div>
    </FieldDrawer>
  );
}
