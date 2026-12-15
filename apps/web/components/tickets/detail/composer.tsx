'use client';

import { conversationSchema, type CannedResponse, type ConversationKind, type SavedSignature, type Ticket } from '@helpdesk/api';
import { Button, Card, cn, Field, IconButton, Input, MultiCombobox, Picker, Tabs, useFieldControl, useToast } from '@helpdesk/ui';
import { ChevronDown, Paperclip, PenLine, Pencil, Send, Upload as UploadIcon, WandSparkles, X } from 'lucide-react';
import Link from 'next/link';
import { forwardRef, useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type TextareaHTMLAttributes } from 'react';
import { filesFrom, UploadList, useUploads } from '@/components/common/attachments';
import { SignatureView } from '@/components/common/signature-view';
import { useMacroSummary } from '@/components/canned/macro-actions';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { check } from '@/lib/errors';
import { useCanned } from '@/lib/queries';
import { CannedList, cannedOptionId, filterCanned, renderCanned, slashTokenAt } from './canned';
import { CannedPicker } from './canned-picker';
import { useTicketMutation } from './use-ticket-mutation';

type Mode = Exclude<ConversationKind, 'incoming'>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normaliseEmail = (t: string) => (EMAIL.test(t.trim()) ? t.trim().toLowerCase() : null);
const firstError = (errors: Record<string, string>, key: string) => errors[key] ?? Object.entries(errors).find(([k]) => k.startsWith(`${key}.`))?.[1];

/** "Signature: Formal ▾" with a live preview of each signature while choosing */
function SignaturePicker({ signatures, value, onChange }: { signatures: SavedSignature[]; value: string | null; onChange: (id: string | null) => void }) {
  const current = signatures.find((s) => s.id === value);
  return (
    <Picker
      label="Signature for this reply"
      options={signatures.map((s) => ({
        value: s.id,
        label: s.name,
        description: s.isDefault ? 'Default' : undefined,
      }))}
      value={value}
      onChange={onChange}
      noneLabel="No signature"
      searchable={signatures.length > 8}
      width={230}
      previewWidth={380}
      preview={(id) => {
        const s = signatures.find((x) => x.id === id);
        return (
          <div className="p-4">
            <p className="mb-2 text-[10.5px] font-bold tracking-[0.06em] text-label uppercase">{s ? `Preview · ${s.name}` : 'No signature'}</p>
            {s ? (
              <div className="rounded-md border border-line-soft bg-white p-3">
                <SignatureView doc={s.doc} />
              </div>
            ) : (
              <p className="text-[12.5px] text-muted">The reply is sent without a signature.</p>
            )}
          </div>
        );
      }}
      trigger={(props, { open }) => (
        <button
          type="button"
          {...props}
          className={cn(
            'inline-flex h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-[12px] text-muted transition hover:bg-primary-50 hover:text-primary',
            open && 'bg-primary-50 text-primary',
          )}
        >
          <PenLine aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">
            Signature: <span className="font-semibold text-ink-2">{current?.name ?? 'None'}</span>
          </span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0" />
        </button>
      )}
    />
  );
}

/**
 * The message field, Outlook style: the text area with the chosen signature shown below it,
 * inside the same box, exactly as the client will see it, and a picker to switch signatures.
 */
const MessageBox = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & {
    tone?: 'private';
    /** Replies only: the agent's signatures and the one chosen for this reply */
    signatures?: {
      list: SavedSignature[];
      value: string | null;
      onChange: (id: string | null) => void;
    };
  }
>(function MessageBox({ tone, signatures, ...rest }, ref) {
  const a11y = useFieldControl(rest);
  const chosen = signatures?.list.find((s) => s.id === signatures.value) ?? null;
  return (
    <div
      className={cn(
        'rounded-md border bg-surface transition hover:border-field-hover focus-within:border-primary focus-within:shadow-ring',
        a11y['aria-invalid'] ? 'border-danger' : 'border-field',
        tone === 'private' && 'bg-[#fffdf5]',
      )}
    >
      <textarea
        ref={ref}
        rows={chosen ? 5 : 7}
        {...rest}
        {...a11y}
        className="block w-full resize-y rounded-md bg-transparent px-3 py-2.5 text-[13.5px] leading-relaxed text-ink placeholder:text-faint focus:outline-none"
      />
      {signatures && (
        <div className="mx-3 border-t border-dashed border-line pt-1.5 pb-2.5">
          <div className="-ml-1.5 flex flex-wrap items-center gap-1">
            {signatures.list.length > 0 ? (
              <SignaturePicker signatures={signatures.list} value={signatures.value} onChange={signatures.onChange} />
            ) : (
              <span className="px-1.5 text-[12px] text-muted">No signatures yet.</span>
            )}
            <Link
              href="/profile#signatures"
              className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] font-semibold text-muted hover:bg-primary-50 hover:text-primary"
            >
              <Pencil aria-hidden className="size-3.5" />
              {signatures.list.length > 0 ? 'Manage' : 'Create one'}
            </Link>
          </div>
          {chosen && <SignatureView doc={chosen.doc} className="mt-1.5" />}
        </div>
      )}
    </div>
  );
});

/** Reply (email to the client) or note composer, with "/" canned responses and typing presence. */
export function Composer({
  ticket,
  mode,
  open,
  onModeChange,
  onClose,
  onTyping,
  onStopTyping,
}: {
  ticket: Ticket;
  mode: Mode;
  /** Closed composers stay mounted (hidden) so an unsent draft is kept */
  open: boolean;
  onModeChange: (mode: Mode) => void;
  onClose: () => void;
  onTyping: () => void;
  onStopTyping: () => void;
}) {
  const me = useMe();
  const can = useCan();
  const canned = useCanned();
  const listId = useId();
  const toast = useToast();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastCaret = useRef(0);
  const uploads = useUploads();
  const [dragging, setDragging] = useState(false);
  // undefined = follow the default; a signature id or null once the agent picks one for this reply
  const [pickedSignature, setPickedSignature] = useState<string | null | undefined>(undefined);
  const defaultSignature = me.signatureOnReply ? (me.signatures.find((s) => s.isDefault)?.id ?? null) : null;
  const pickedExists = pickedSignature === null || me.signatures.some((s) => s.id === pickedSignature);
  const signatureId = pickedSignature !== undefined && pickedExists ? pickedSignature : defaultSignature;
  const defaultTo = ticket.requesterDetail.email ? [ticket.requesterDetail.email] : [];

  const [to, setTo] = useState<string[]>(defaultTo);
  const [cc, setCc] = useState<string[]>(ticket.cc);
  const [bcc, setBcc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(ticket.cc.length > 0);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState(`Re: ${ticket.subject} [${ticket.displayId}]`);
  // null = untouched
  const [draft, setDraft] = useState<string | null>(null);
  const body = draft ?? '';
  const setBody = (next: string | ((current: string) => string)) => setDraft((d) => (typeof next === 'function' ? next(d ?? '') : next));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [slash, setSlash] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  // A macro whose reply text was inserted; its ticket actions wait for the agent's confirmation
  const [pendingMacro, setPendingMacro] = useState<CannedResponse | null>(null);
  const macroBarRef = useRef<HTMLDivElement>(null);
  // The bar sits by the Send button, which may be below the fold in a long reply
  useEffect(() => {
    if (pendingMacro) macroBarRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [pendingMacro]);
  const macroSummary = useMacroSummary();
  const applyMacro = useTicketMutation(ticket.id, (macro: CannedResponse) => api.tickets.applyMacro(ticket.id, macro.id), {
    timer: true,
    success: `${pendingMacro?.title ?? 'Macro'} applied`,
    onSuccess: () => setPendingMacro(null),
  });

  const suggestions = slash ? filterCanned(canned.data ?? [], slash.query) : [];
  const suggesting = slash !== null && suggestions.length > 0;

  const send = useTicketMutation(ticket.id, (input: Parameters<typeof api.tickets.addConversation>[1]) => api.tickets.addConversation(ticket.id, input), {
    timer: true,
    success: mode === 'reply' ? 'Reply sent' : 'Note added',
    onSuccess: () => {
      setDraft(null);
      setBcc([]);
      setErrors({});
      uploads.reset();
      setPickedSignature(undefined);
      onClose();
    },
  });

  // Focus the message whenever the composer opens or switches type
  useEffect(() => {
    if (open) textareaRef.current?.focus();
  }, [open, mode]);

  if (!can('tickets.reply')) {
    return <Card className="px-5 py-4 text-[13px] text-muted">You can read this ticket, but your role cannot reply or add notes.</Card>;
  }

  const changeMode = (next: Mode) => {
    onModeChange(next);
    setErrors({});
  };

  const placeCaret = (pos: number) =>
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(pos, pos);
    });

  const insertAt = (start: number, end: number, text: string) => {
    setBody((b) => b.slice(0, start) + text + b.slice(end));
    setSlash(null);
    placeCaret(start + text.length);
    onTyping();
  };

  const offerMacro = (item: CannedResponse) => {
    if (!item.actions.length) return;
    applyMacro.reset();
    setPendingMacro(item);
  };

  const pickSlash = (item: CannedResponse) => {
    if (!slash) return;
    insertAt(slash.start, lastCaret.current, renderCanned(item, ticket, me));
    offerMacro(item);
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setBody(e.target.value);
    lastCaret.current = e.target.selectionStart;
    setSlash(slashTokenAt(e.target.value, e.target.selectionStart));
    setActive(0);
    onTyping();
  };

  const addFiles = (files: File[]) => {
    if (!files.length) return;
    const problems = uploads.add(files);
    problems.slice(0, 3).forEach((p) => toast.error(p));
    if (problems.length > 3) toast.error(`${problems.length - 3} more files could not be attached`);
    setErrors((e) => {
      const next = { ...e };
      delete next.attachmentIds;
      return next;
    });
  };

  const submit = () => {
    if (send.isPending) return;
    if (uploads.uploading) {
      setErrors({
        attachmentIds: 'Wait for the attachments to finish uploading',
      });
      return;
    }
    if (uploads.failed) {
      setErrors({
        attachmentIds: 'Remove the attachments that failed to upload, then send again',
      });
      return;
    }
    const isReply = mode === 'reply';
    const parsed = check(
      conversationSchema,
      isReply
        ? {
            kind: mode,
            body,
            to,
            cc,
            bcc,
            subject,
            attachmentIds: uploads.ids,
            signatureId,
          }
        : { kind: mode, body, attachmentIds: uploads.ids },
    );
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    onStopTyping();
    send.mutate(parsed.data);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggesting) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        setActive((i) => (i + delta + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const item = suggestions[active];
        if (item) pickSlash(item);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlash(null);
        return;
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      submit();
    }
  };

  const isReply = mode === 'reply';
  const sendLabel = isReply ? 'Send reply' : mode === 'note_private' ? 'Add private note' : 'Add public note';

  return (
    <Card hidden={!open} className={isReply ? undefined : mode === 'note_private' ? 'border-[#f6dfa6]' : 'border-[#bfe6ee]'}>
      <form
        noValidate
        aria-label="Reply or add a note"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          const files = filesFrom(e.dataTransfer);
          if (!files.length) return;
          e.preventDefault();
          setDragging(false);
          addFiles(files);
        }}
        className="relative space-y-3 px-5 py-4"
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-1.5 z-30 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-primary-50/90 text-center">
            <p className="flex flex-col items-center gap-1.5 text-[13px] font-semibold text-primary">
              <UploadIcon aria-hidden className="size-6" />
              Drop files to attach
              <span className="text-[11.5px] font-medium text-muted">Up to 10 files · 10 MB each · 25 MB in total</span>
            </p>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <Tabs<Mode>
            label="Message type"
            value={mode}
            onChange={changeMode}
            items={[
              { key: 'reply', label: 'Reply' },
              { key: 'note_private', label: 'Private note' },
              { key: 'note_public', label: 'Public note' },
            ]}
          />
          <IconButton label={draft ? 'Close (your draft is kept)' : 'Close'} onClick={onClose}>
            <X />
          </IconButton>
        </div>
        {isReply && (
          <div className="space-y-3">
            <Field
              label="To"
              required
              error={firstError(errors, 'to')}
              aside={
                <span className="flex gap-1 text-[12px] font-semibold">
                  {!showCc && (
                    <button type="button" onClick={() => setShowCc(true)} className="rounded-md px-1.5 text-primary hover:bg-primary-50">
                      Cc
                    </button>
                  )}
                  {!showBcc && (
                    <button type="button" onClick={() => setShowBcc(true)} className="rounded-md px-1.5 text-primary hover:bg-primary-50">
                      Bcc
                    </button>
                  )}
                </span>
              }
            >
              <MultiCombobox options={[]} values={to} onChange={setTo} creatable normaliseCreated={normaliseEmail} placeholder="Add an email address" />
            </Field>
            {showCc && (
              <Field label="Cc" error={firstError(errors, 'cc')}>
                <MultiCombobox options={[]} values={cc} onChange={setCc} creatable normaliseCreated={normaliseEmail} placeholder="Add an email address" />
              </Field>
            )}
            {showBcc && (
              <Field label="Bcc" error={firstError(errors, 'bcc')}>
                <MultiCombobox options={[]} values={bcc} onChange={setBcc} creatable normaliseCreated={normaliseEmail} placeholder="Add an email address" />
              </Field>
            )}
            <Field label="Subject" error={errors.subject}>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={250} />
            </Field>
          </div>
        )}
        <div className="relative">
          {suggesting && (
            <div className="absolute right-0 bottom-full left-0 z-40 mb-2 animate-pop-in rounded-lg border border-line bg-surface shadow-pop">
              <CannedList id={listId} label="Canned response suggestions" items={suggestions} active={active} onHover={setActive} onPick={pickSlash} />
            </div>
          )}
          <Field
            label={isReply ? 'Message' : 'Note'}
            error={errors.body}
            hint={
              isReply
                ? 'Type / to insert a canned response. Paste or drop files to attach. Ctrl + Enter sends.'
                : 'Type / for canned responses. Paste or drop files to attach.'
            }
          >
            <MessageBox
              ref={textareaRef}
              rows={7}
              value={body}
              onChange={onChange}
              onKeyDown={onKeyDown}
              onSelect={(e) => {
                lastCaret.current = e.currentTarget.selectionStart;
              }}
              onBlur={() => {
                setSlash(null);
                onStopTyping();
              }}
              onPaste={(e) => {
                // Pasted screenshots and copied files become attachments; text pastes as usual
                const files = filesFrom(e.clipboardData);
                if (!files.length) return;
                e.preventDefault();
                addFiles(
                  files.map((f, i) => (f.name === 'image.png' ? new File([f], `pasted-image-${Date.now()}${i ? `-${i}` : ''}.png`, { type: f.type }) : f)),
                );
              }}
              placeholder={isReply ? 'Write your reply…' : mode === 'note_private' ? 'Only agents will see this note…' : 'Visible to everyone on the ticket…'}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggesting}
              aria-controls={suggesting ? listId : undefined}
              aria-activedescendant={suggesting ? cannedOptionId(listId, active) : undefined}
              tone={mode === 'note_private' ? 'private' : undefined}
              signatures={
                isReply
                  ? {
                      list: me.signatures,
                      value: signatureId,
                      onChange: setPickedSignature,
                    }
                  : undefined
              }
            />
          </Field>
        </div>
        {pendingMacro && (
          <div
            ref={macroBarRef}
            role="status"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[#e2d6f7] bg-[#f7f3fe] px-3 py-2.5"
          >
            <WandSparkles aria-hidden className="size-4 shrink-0 text-[#6d3fc4]" />
            <p className="min-w-0 flex-1 text-[12.5px] text-ink-2">
              <span className="font-semibold text-heading">
                Apply {pendingMacro.actions.length} action
                {pendingMacro.actions.length === 1 ? '' : 's'} from “{pendingMacro.title}”:
              </span>{' '}
              {macroSummary(pendingMacro.actions)}
            </p>
            <div className="flex shrink-0 gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setPendingMacro(null)} disabled={applyMacro.isPending}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" loading={applyMacro.isPending} onClick={() => applyMacro.mutate(pendingMacro)}>
                Apply
              </Button>
            </div>
          </div>
        )}
        <UploadList items={uploads.items} onRemove={uploads.remove} />
        {errors.attachmentIds && (
          <p role="alert" className="text-[12.5px] font-medium text-danger">
            {errors.attachmentIds}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            tabIndex={-1}
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-primary-50 hover:text-primary',
              uploads.items.length > 0 && 'text-primary',
            )}
          >
            <Paperclip aria-hidden className="size-4" />
            Attach{uploads.items.length > 0 && ` (${uploads.items.length})`}
          </button>
          <CannedPicker
            items={canned.data ?? []}
            onPick={(item) => {
              if (item.body) insertAt(lastCaret.current, lastCaret.current, renderCanned(item, ticket, me));
              offerMacro(item);
            }}
          />
          <Button type="submit" variant="primary" icon={<Send />} loading={send.isPending} disabled={uploads.uploading} className="ml-auto">
            {uploads.uploading ? 'Uploading…' : sendLabel}
          </Button>
        </div>
      </form>
    </Card>
  );
}
