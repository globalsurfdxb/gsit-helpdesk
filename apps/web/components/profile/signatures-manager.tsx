'use client';

import {
  EMPTY_SIGNATURE,
  formatRelative,
  MAX_SIGNATURES,
  queryKeys,
  signatureKey,
  sortSignatures,
  type Me,
  type SavedSignature,
  type SignatureDoc,
} from '@helpdesk/api';
import { Badge, Button, Card, CardBody, CardHeader, cn, ConfirmDialog, Field, Input, Menu, Toggle } from '@helpdesk/ui';
import { Copy, FileSignature, MoreHorizontal, Pencil, Plus, Save, Star, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { apiFieldErrors } from '@/lib/errors';
import { SignatureView } from '@/components/common/signature-view';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { EmailPreview } from './email-preview';
import { SignatureEditor } from './signature-editor';

const NEW = '__new__';

interface Draft {
  name: string;
  doc: SignatureDoc;
}

/** Starting points, filled in with the agent's own details */
function templates(me: Me): (Draft & { description: string })[] {
  const phone = me.phone ?? '';
  const tel = phone ? [{ type: 'text' as const, text: phone, href: `tel:${phone.replace(/\s/g, '')}`, color: '#2563eb' }] : [];
  const title = me.jobTitle ?? '';
  return [
    {
      name: 'Formal',
      description: 'Sign-off, name, title and contact line',
      doc: {
        lines: [
          { children: [{ type: 'text', text: 'Best regards,' }] },
          { children: [{ type: 'text', text: me.name, bold: true, color: '#1a2756', size: 'lg' }] },
          ...(title ? [{ children: [{ type: 'text' as const, text: title, color: '#64748b' }] }] : []),
          { children: [] },
          {
            children: [
              { type: 'text', text: 'GS IT Remote Support', bold: true, color: '#1a2756' },
              ...(tel.length ? [{ type: 'text' as const, text: '  ·  ', color: '#64748b' }, ...tel] : []),
            ],
          },
        ],
      },
    },
    {
      name: 'Short',
      description: 'One line with your name and phone',
      doc: {
        lines: [
          {
            children: [
              { type: 'text', text: me.name, bold: true, color: '#1a2756' },
              ...(title ? [{ type: 'text' as const, text: ` · ${title}`, color: '#64748b' }] : []),
            ],
          },
          {
            children: [
              { type: 'text', text: 'GS IT Remote Support', color: '#64748b' },
              ...(tel.length ? [{ type: 'text' as const, text: ' · ', color: '#64748b' }, ...tel] : []),
            ],
          },
        ],
      },
    },
  ];
}

const uniqueName = (base: string, taken: SavedSignature[]) => {
  const has = (n: string) => taken.some((s) => s.name.toLowerCase() === n.toLowerCase());
  if (!has(base)) return base;
  for (let i = 2; ; i++) if (!has(`${base} ${i}`)) return `${base} ${i}`;
};

/** The first lines of a signature, small, for the list */
function Miniature({ doc }: { doc: SignatureDoc }) {
  const lines = doc.lines.filter((l) => l.children.length).slice(0, 2);
  return (
    <div aria-hidden className="pointer-events-none mt-1 max-h-[34px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
      <SignatureView doc={{ lines }} className="origin-top-left scale-[0.82] text-[12px] leading-snug" />
    </div>
  );
}

/**
 * Profile → Email signatures: a list of named signatures, and for the selected one the editor
 * beside a live email preview. Unsaved edits are kept until saved or discarded.
 */
export function SignaturesManager({ me }: { me: Me }) {
  const now = useNow();
  const list = sortSignatures(me.signatures);
  const [selectedId, setSelectedId] = useState<string | null>(list[0]?.id ?? null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [deleting, setDeleting] = useState<SavedSignature | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const editorLabel = useId();
  const listLabel = useId();

  // A signature deleted in another tab falls back to the first one
  const saved = selectedId && selectedId !== NEW ? (list.find((s) => s.id === selectedId) ?? null) : null;
  const isNew = selectedId === NEW;
  const effectiveId = isNew || saved ? selectedId : (list[0]?.id ?? null);
  const current: Draft | null = draft ?? (saved ? { name: saved.name, doc: saved.doc } : effectiveId ? { name: list[0]!.name, doc: list[0]!.doc } : null);
  const base = saved ?? (effectiveId && !isNew ? list[0] : null);
  const dirty = draft !== null && (isNew || !base || draft.name.trim() !== base.name || signatureKey(draft.doc) !== signatureKey(base.doc));
  const full = list.length >= MAX_SIGNATURES;

  const invalidate = [queryKeys.me];
  const save = useApiMutation(
    (d: Draft) => (isNew || !base ? api.me.signatures.create({ name: d.name, doc: d.doc }) : api.me.signatures.update(base.id, { name: d.name, doc: d.doc })),
    {
      invalidate,
      success: (s) => `Signature “${s.name}” saved`,
      toastErrors: false,
      onSuccess: (s) => {
        setSelectedId(s.id);
        setDraft(null);
      },
    },
  );
  const duplicate = useApiMutation((id: string) => api.me.signatures.duplicate(id), {
    invalidate,
    success: (s) => `Created “${s.name}”`,
    onSuccess: (s) => {
      setSelectedId(s.id);
      setDraft(null);
    },
  });
  const setDefault = useApiMutation((id: string) => api.me.signatures.update(id, { isDefault: true }), {
    invalidate,
    success: (s) => `“${s.name}” is now your default`,
  });
  const remove = useApiMutation((s: SavedSignature) => api.me.signatures.remove(s.id).then(() => s), {
    invalidate,
    success: (s) => `Deleted “${s.name}”`,
    onSuccess: (s) => {
      setDeleting(null);
      if (s.id === effectiveId) {
        setSelectedId(null);
        setDraft(null);
      }
    },
  });
  const toggleOnReply = useApiMutation(
    (on: boolean) => api.me.update({ name: me.name, phone: me.phone ?? null, jobTitle: me.jobTitle ?? null, signatureOnReply: on }),
    {
      invalidate: [queryKeys.me, queryKeys.agents],
      success: (m) => (m.signatureOnReply ? 'Your default signature will be added to replies' : 'Signatures are off for new replies'),
    },
  );

  const fieldErrors = apiFieldErrors(save.error);
  const saveError = save.error && !fieldErrors.name ? (save.error instanceof Error ? save.error.message : 'The signature could not be saved') : null;

  // Leaving the page with unsaved edits asks first
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** Runs an action now, or after Save / Discard when there are unsaved edits */
  const guard = (action: () => void) => (dirty ? setPending(() => action) : action());

  const select = (id: string) =>
    guard(() => {
      setSelectedId(id);
      setDraft(null);
      save.reset();
    });

  const startNew = (from?: Draft) =>
    guard(() => {
      setSelectedId(NEW);
      setDraft({ name: uniqueName(from?.name ?? 'New signature', list), doc: from?.doc ?? EMPTY_SIGNATURE });
      save.reset();
      requestAnimationFrame(() => nameRef.current?.select());
    });

  const rename = (id: string) =>
    guard(() => {
      setSelectedId(id);
      setDraft(null);
      requestAnimationFrame(() => nameRef.current?.select());
    });

  const update = (next: Partial<Draft>) => current && setDraft({ ...current, ...next });

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const i = list.findIndex((s) => s.id === effectiveId);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length];
      if (next) select(next.id);
    } else if (e.key === 'Delete' && list[i]) {
      e.preventDefault();
      setDeleting(list[i]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      requestAnimationFrame(() => nameRef.current?.focus());
    }
  };

  return (
    <Card className="@container">
      <CardHeader
        title="Email signatures"
        description="Keep a signature for each kind of email and pick one per reply. The preview shows exactly what clients will see."
        actions={
          <Button
            variant="primary"
            icon={<Plus />}
            onClick={() => startNew()}
            disabled={full}
            title={full ? `You can keep up to ${MAX_SIGNATURES} signatures` : undefined}
          >
            New signature
          </Button>
        }
      />
      {/* Widths follow the card, not the window: it sits beside the identity card on wide screens */}
      <CardBody className="grid gap-6 @3xl:grid-cols-[260px_minmax(0,1fr)]">
        {/* Saved signatures */}
        <div className="space-y-3">
          <p id={listLabel} className="text-[11.5px] font-bold tracking-[0.06em] text-label uppercase">
            Your signatures · {list.length} of {MAX_SIGNATURES}
          </p>
          {list.length === 0 && !isNew ? (
            <p className="rounded-lg border border-dashed border-line px-3 py-4 text-[12.5px] text-muted">No signatures yet.</p>
          ) : (
            <ul
              role="listbox"
              aria-labelledby={listLabel}
              tabIndex={0}
              aria-activedescendant={effectiveId && !isNew ? `sig-${effectiveId}` : undefined}
              onKeyDown={onListKey}
              className="space-y-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {isNew && draft && (
                <li role="option" aria-selected className="rounded-lg border border-primary bg-primary-50 px-3 py-2.5">
                  <p className="truncate text-[13px] font-semibold text-primary">{draft.name || 'Untitled'}</p>
                  <p className="text-[11.5px] text-muted">Not saved yet</p>
                </li>
              )}
              {list.map((s) => {
                const active = s.id === effectiveId && !isNew;
                return (
                  <li
                    key={s.id}
                    id={`sig-${s.id}`}
                    role="option"
                    aria-selected={active}
                    onClick={() => !active && select(s.id)}
                    className={cn(
                      'group relative cursor-pointer rounded-lg border px-3 py-2.5 transition',
                      active ? 'border-primary bg-primary-50' : 'border-line bg-surface hover:border-primary-100 hover:bg-[#f7f9ff]',
                    )}
                  >
                    <div className="flex items-center gap-2 pr-7">
                      <p className={cn('min-w-0 truncate text-[13px] font-semibold', active ? 'text-primary' : 'text-ink')}>
                        {active && draft?.name ? draft.name : s.name}
                      </p>
                      {s.isDefault && (
                        <Badge size="sm" tone="blue">
                          Default
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11.5px] text-muted">{active && dirty ? 'Unsaved changes' : `Edited ${formatRelative(s.updatedAt, now)}`}</p>
                    <Miniature doc={active && draft ? draft.doc : s.doc} />
                    <div className="absolute top-2 right-1.5" onClick={(e) => e.stopPropagation()}>
                      <Menu
                        width={200}
                        trigger={(props) => (
                          <button
                            type="button"
                            {...props}
                            aria-label={`Actions for ${s.name}`}
                            className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink"
                          >
                            <MoreHorizontal className="size-4" />
                          </button>
                        )}
                        items={[
                          { key: 'rename', label: 'Rename', icon: <Pencil />, onSelect: () => rename(s.id) },
                          { key: 'duplicate', label: 'Duplicate', icon: <Copy />, disabled: full, onSelect: () => guard(() => duplicate.mutate(s.id)) },
                          { key: 'default', label: 'Set as default', icon: <Star />, disabled: s.isDefault, onSelect: () => setDefault.mutate(s.id) },
                          'separator',
                          { key: 'delete', label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => setDeleting(s) },
                        ]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="border-t border-line-soft pt-3">
            <Toggle
              checked={me.signatureOnReply}
              onChange={(on) => toggleOnReply.mutate(on)}
              disabled={toggleOnReply.isPending || list.length === 0}
              label="Add my default signature to replies"
              description="You can switch or remove it in each reply. Never added to notes."
            />
          </div>
        </div>

        {/* Selected signature: editor beside the live preview */}
        {current ? (
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Name" error={fieldErrors.name} className="min-w-[220px] flex-1">
                <Input
                  ref={nameRef}
                  value={current.name}
                  onChange={(e) => update({ name: e.target.value })}
                  maxLength={40}
                  placeholder="e.g. Formal, Short, AMC clients"
                />
              </Field>
              <div className="flex items-center gap-2 pb-0.5">
                {dirty && (
                  <Badge tone="amber" size="sm">
                    Unsaved changes
                  </Badge>
                )}
                {base && !isNew && !base.isDefault && (
                  <Button size="sm" icon={<Star />} onClick={() => setDefault.mutate(base.id)} loading={setDefault.isPending}>
                    Set as default
                  </Button>
                )}
                {dirty && (
                  <Button size="sm" onClick={() => (isNew ? (setDraft(null), setSelectedId(null)) : setDraft(null))} disabled={save.isPending}>
                    Discard
                  </Button>
                )}
                <Button size="sm" variant="primary" icon={<Save />} loading={save.isPending} disabled={!dirty} onClick={() => draft && save.mutate(draft)}>
                  Save
                </Button>
              </div>
            </div>
            {saveError && (
              <p role="alert" className="text-[12.5px] font-medium text-danger">
                {saveError}
              </p>
            )}
            <div className="grid items-start gap-5 @6xl:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <p id={editorLabel} className="text-[12.5px] font-semibold text-ink-2">
                  Signature
                </p>
                <SignatureEditor key={effectiveId ?? 'none'} value={current.doc} onChange={(doc) => update({ doc })} labelId={editorLabel} />
              </div>
              <EmailPreview doc={current.doc} agentName={me.name} signatureName={current.name} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line px-6 py-10 text-center">
            <span className="mb-3 grid size-12 place-items-center rounded-lg bg-primary-50 text-primary">
              <FileSignature aria-hidden className="size-6" />
            </span>
            <p className="text-[14px] font-bold text-heading">No signatures yet</p>
            <p className="mt-1 max-w-sm text-[12.5px] text-muted">Create one from scratch, or start from a template filled in with your details.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={<Plus />} onClick={() => startNew()}>
                Create your first signature
              </Button>
              {templates(me).map((t) => (
                <Button key={t.name} onClick={() => startNew(t)} title={t.description}>
                  Start from “{t.name}”
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardBody>

      <ConfirmDialog
        open={pending !== null}
        tone="primary"
        title={`Save changes to “${current?.name || 'this signature'}”?`}
        description="You have edits that are not saved yet."
        confirmLabel="Save"
        secondaryLabel="Discard"
        busy={save.isPending}
        onConfirm={() => {
          if (!draft) return;
          const next = pending;
          save.mutate(draft, {
            onSuccess: () => {
              setPending(null);
              next?.();
            },
            onError: () => setPending(null),
          });
        }}
        onSecondary={() => {
          const next = pending;
          setDraft(null);
          setPending(null);
          next?.();
        }}
        onCancel={() => setPending(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name}”?`}
        description={
          deleting?.isDefault && list.length > 1
            ? 'This is your default signature. Your oldest remaining signature becomes the default. Replies already sent keep their signature.'
            : 'Replies already sent keep their signature.'
        }
        confirmLabel="Delete signature"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </Card>
  );
}
