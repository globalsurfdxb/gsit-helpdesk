'use client';

import { createTicketSchema, queryKeys, type Contact, type CreateTicketInput, type Priority, type Source } from '@helpdesk/api';
import {
  Alert,
  Button,
  buttonClass,
  Card,
  CardBody,
  CardHeader,
  Combobox,
  type ComboOption,
  EmptyState,
  Field,
  FormSkeleton,
  Input,
  MultiCombobox,
  PageHeader,
  Dropdown,
  Textarea,
} from '@helpdesk/ui';
import { ShieldOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  agentOptions,
  categoryOptions,
  groupOptions,
  normaliseEmail,
  normaliseTag,
  PRIORITY_OPTIONS,
  SOURCE_OPTIONS,
  statusOptions,
  tagOptions,
} from '@/components/tickets/list/options';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { apiFieldErrors, check, errorMessage } from '@/lib/errors';
import { useAgents, useApiMutation, useCategories, useContact, useGroups, useStatuses, useTags } from '@/lib/queries';
import { ContactSection, type NewContact } from './contact-section';

const AUTO = '__auto__';
const UNASSIGNED = '__unassigned__';

/** Agent-created ticket (phone call, walk-in, chat hand-off…), Freshservice “New ticket”. */
export function NewTicketForm() {
  const can = useCan();
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const statuses = useStatuses();
  const agents = useAgents();
  const groups = useGroups();
  const categories = useCategories();
  const tags = useTags();

  const prefillId = params.get('requesterId');
  const prefill = useContact(prefillId);
  const [isNew, setIsNew] = useState(false);
  const [picked, setPicked] = useState<Contact | null | undefined>(undefined);
  // Until the agent picks someone, the contact from ?requesterId= is used
  const contact = picked === undefined ? (prefill.data ?? null) : picked;
  const [newContact, setNewContact] = useState<NewContact>({ name: '', email: '', phone: '' });
  const [cc, setCc] = useState<string[]>([]);
  const [subject, setSubject] = useState(() => params.get('subject') ?? '');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<Source>('phone');
  const [statusId, setStatusId] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<string>(AUTO);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [ticketTags, setTicketTags] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const defaultStatusId = statuses.data?.find((s) => s.category === 'open' && s.system)?.id ?? statuses.data?.[0]?.id ?? '';
  const effectiveStatusId = statusId || defaultStatusId;

  const canAssign = can('tickets.assign');
  const assigneeOptions = useMemo<ComboOption[]>(() => {
    const fixed: ComboOption[] = [
      { value: AUTO, label: 'Auto-assign (round-robin)', description: 'The next available agent in the group' },
      { value: UNASSIGNED, label: 'Unassigned', description: 'Leave it in the queue' },
    ];
    if (canAssign) return [...fixed, ...agentOptions(agents.data ?? [])];
    return [...fixed, { value: me.id, label: `Me (${me.name})` }];
  }, [canAssign, agents.data, me.id, me.name]);

  const create = useApiMutation((input: CreateTicketInput) => api.tickets.create(input), {
    invalidate: [queryKeys.tickets.all, queryKeys.contacts.all],
    success: (t) => `${t.displayId} created`,
    toastErrors: false,
    onSuccess: (t) => router.push(`/tickets/${t.id}`),
  });

  if (!can('tickets.create')) {
    return (
      <Card>
        <EmptyState
          icon={ShieldOff}
          title="You don't have permission to create tickets"
          description="Ask a lead or administrator to grant the “Create tickets” privilege."
          action={
            <Link href="/tickets" className={buttonClass()}>
              Back to tickets
            </Link>
          }
        />
      </Card>
    );
  }

  const submit = () => {
    const input: CreateTicketInput = {
      ...(isNew ? { requester: { name: newContact.name, email: newContact.email, phone: newContact.phone } } : { requesterId: contact?.id }),
      subject,
      description,
      source,
      statusId: effectiveStatusId || undefined,
      priority,
      categoryId,
      groupId,
      ...(assignee === AUTO ? {} : { assigneeId: assignee === UNASSIGNED ? null : assignee }),
      tags: ticketTags,
      cc,
    };
    const parsed = check(createTicketSchema, input);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    create.mutate(input, { onError: (e) => setErrors(apiFieldErrors(e)) });
  };

  const loading = statuses.isPending || (prefillId !== null && prefill.isPending && picked === undefined);
  const generalError = create.isError && !Object.keys(apiFieldErrors(create.error)).length ? errorMessage(create.error) : null;

  const formActions = (
    <>
      <Link href="/tickets" className={buttonClass()}>
        Cancel
      </Link>
      <Button type="submit" variant="primary" loading={create.isPending}>
        Create ticket
      </Button>
    </>
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <PageHeader
        title="New ticket"
        description="Log a request received by phone, walk-in or chat. Email and WhatsApp requests create tickets automatically."
        actions={<div className="hidden items-center gap-2 md:flex">{formActions}</div>}
      />
      {loading ? (
        <FormSkeleton label="Loading the form" sections={[3, 3]} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-5">
            {(generalError || Object.keys(errors).length > 0) && (
              <Alert tone="danger" title="The ticket was not created">
                {generalError ?? 'Check the highlighted fields.'}
              </Alert>
            )}
            <Card>
              <CardHeader title="Contact" description="Who is the request from?" />
              <CardBody className="space-y-4">
                <ContactSection
                  isNew={isNew}
                  onIsNewChange={setIsNew}
                  contact={contact}
                  onContactChange={setPicked}
                  newContact={newContact}
                  onNewContactChange={setNewContact}
                  errors={errors}
                />
                <Field label="Cc" hint="Also sent every public reply. Press Enter or comma after each address." error={errors.cc}>
                  <MultiCombobox
                    options={[]}
                    values={cc}
                    onChange={setCc}
                    creatable
                    normaliseCreated={normaliseEmail}
                    createLabel={(t) => `Add ${t}`}
                    placeholder="name@company.com"
                  />
                </Field>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Request" />
              <CardBody className="space-y-4">
                <Field label="Subject" required error={errors.subject}>
                  <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} placeholder="Short summary of the issue" />
                </Field>
                <Field label="Description" required error={errors.description}>
                  <Textarea
                    rows={8}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What happened, who is affected and what has been tried"
                  />
                </Field>
              </CardBody>
            </Card>
          </div>

          <Card className="h-fit xl:sticky xl:top-[84px]">
            <CardHeader title="Properties" />
            <CardBody className="space-y-4">
              <Field label="Source" required error={errors.source}>
                <Dropdown<Source> options={SOURCE_OPTIONS} value={source} onChange={(v) => v && setSource(v)} />
              </Field>
              <Field label="Status" error={errors.statusId}>
                <Dropdown options={statusOptions(statuses.data ?? [])} value={effectiveStatusId || null} onChange={(v) => v && setStatusId(v)} />
              </Field>
              <Field label="Priority" required error={errors.priority}>
                <Dropdown<Priority> options={PRIORITY_OPTIONS} value={priority} onChange={(v) => v && setPriority(v)} />
              </Field>
              <Field label="Group" error={errors.groupId}>
                <Combobox options={groupOptions(groups.data ?? [])} value={groupId} onChange={setGroupId} clearable noneLabel="No group" />
              </Field>
              <Field label="Agent" error={errors.assigneeId} hint={canAssign ? undefined : 'Assigning to other agents needs the “Assign tickets” privilege.'}>
                <Combobox options={assigneeOptions} value={assignee} onChange={(v) => setAssignee(v ?? AUTO)} />
              </Field>
              <Field label="Category" error={errors.categoryId}>
                <Combobox options={categoryOptions(categories.data ?? [])} value={categoryId} onChange={setCategoryId} clearable noneLabel="No category" />
              </Field>
              <Field label="Tags" error={errors.tags}>
                <MultiCombobox
                  options={tagOptions(tags.data ?? [])}
                  values={ticketTags}
                  onChange={setTicketTags}
                  creatable
                  normaliseCreated={normaliseTag}
                  placeholder="Add tags"
                />
              </Field>
            </CardBody>
          </Card>
        </div>
      )}
      {/* Phones: keep the form actions in reach at the bottom of the screen */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex justify-end gap-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 md:hidden">
        {formActions}
      </div>
    </form>
  );
}
