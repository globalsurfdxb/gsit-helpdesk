'use client';

/**
 * The public form where an existing client checks and corrects their company details. Like the
 * onboarding form, it must stay separate from the agent app: only the public client, shared schemas
 * and UI components here.
 */
import {
  ApiError,
  clientUpdateSubmissionSchema,
  formatDate,
  MAX_ONBOARDING_CONTACTS,
  type ClientUpdateSubmissionInput,
  type PublicClientUpdateLink,
} from '@helpdesk/api';
import { Badge, Button } from '@helpdesk/ui';
import { Clock, Undo2, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { check, errorMessage } from '@/lib/errors';
import { publicClientUpdate } from '@/lib/public-api';
import {
  AddressSection,
  companyInput,
  CompanySection,
  contactInput,
  ContactList,
  FinishSection,
  focusFirstError,
  FormLoading,
  Honeypot,
  LinkProblem,
  OverUsersNotice,
  Section,
  Submitted,
  toContactForm,
  type CompanyValues,
  type ContactForm,
} from './public-form-parts';

interface FormValues extends CompanyValues {
  contacts: ContactForm[];
  notes: string;
  confirmed: boolean;
  fax: string;
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; link: PublicClientUpdateLink; original: ContactForm[] }
  | { kind: 'unavailable' }
  | { kind: 'used' }
  | { kind: 'failed'; message: string }
  | { kind: 'done'; reference: string; organisationName: string };

const MAX_CONTACTS = MAX_ONBOARDING_CONTACTS + 1;

function fromLink(link: PublicClientUpdateLink, contacts: ContactForm[]): FormValues {
  const a = link.company.address;
  return {
    name: link.company.name,
    website: link.company.website ?? '',
    phone: link.company.phone ?? '',
    domains: link.company.domains,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    state: a.state,
    country: a.country,
    postalCode: a.postalCode,
    contacts,
    notes: '',
    confirmed: false,
    fax: '',
  };
}

function toInput(v: FormValues): ClientUpdateSubmissionInput {
  return {
    company: companyInput(v),
    contacts: v.contacts.map((c) => ({ ...contactInput(c), ref: c.ref ?? null })),
    notes: v.notes,
    confirmed: v.confirmed as true,
    fax: v.fax,
  };
}

const sameContact = (a: ContactForm, b: ContactForm) =>
  a.name.trim() === b.name.trim() &&
  a.email.trim() === b.email.trim() &&
  a.phone.trim() === b.phone.trim() &&
  a.whatsapp.trim() === b.whatsapp.trim() &&
  a.jobTitle.trim() === b.jobTitle.trim();

export function UpdateForm({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [v, setValues] = useState<FormValues | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let live = true;
    publicClientUpdate
      .get(token)
      .then((link) => {
        if (!live) return;
        const original = link.contacts.map(toContactForm);
        setValues(fromLink(link, original));
        setPhase({ kind: 'ready', link, original });
      })
      .catch((err: unknown) => {
        if (!live) return;
        if (err instanceof ApiError && err.status === 410) setPhase({ kind: 'used' });
        else if (err instanceof ApiError && err.status === 404) setPhase({ kind: 'unavailable' });
        else setPhase({ kind: 'failed', message: errorMessage(err) });
      });
    return () => {
      live = false;
    };
  }, [token]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K], errorKeys: string[] = [`company.${String(key)}`]) => {
    setValues((x) => (x ? { ...x, [key]: value } : x));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(next)) if (errorKeys.some((p) => k === p || k.startsWith(`${p}.`))) delete next[k];
      return next;
    });
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (phase.kind !== 'ready' || !v) return;
    setSubmitError(null);
    const result = check(clientUpdateSubmissionSchema, toInput(v));
    if (!result.ok) {
      setErrors(result.errors);
      requestAnimationFrame(() => focusFirstError(formRef.current));
      return;
    }
    setSubmitting(true);
    try {
      const receipt = await publicClientUpdate.submit(token, toInput(v));
      setPhase({ kind: 'done', reference: receipt.reference, organisationName: phase.link.organisationName });
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) setPhase({ kind: 'used' });
      else if (err instanceof ApiError && err.status === 404) setPhase({ kind: 'unavailable' });
      else {
        if (err instanceof ApiError && Object.keys(err.fields).length) {
          setErrors(err.fields);
          requestAnimationFrame(() => focusFirstError(formRef.current));
        }
        setSubmitError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (phase.kind === 'loading') return <FormLoading />;
  if (phase.kind === 'unavailable' || phase.kind === 'used') return <LinkProblem kind={phase.kind} />;
  if (phase.kind === 'failed') return <LinkProblem kind="failed" message={phase.message} />;
  if (phase.kind === 'done') {
    return (
      <Submitted
        reference={phase.reference}
        description={`The ${phase.organisationName} team will check the changes and update your account. Keep the reference above in case you need to contact us about this request.`}
      />
    );
  }
  if (!v) return <FormLoading />;

  const { link, original } = phase;
  const originalByRef = new Map(original.map((c) => [c.ref!, c]));
  const listed = new Set(v.contacts.map((c) => c.ref).filter(Boolean));
  const removed = original.filter((c) => !listed.has(c.ref));
  const badge = (c: ContactForm) => {
    if (!c.ref)
      return (
        <Badge tone="blue" size="sm">
          New
        </Badge>
      );
    const was = originalByRef.get(c.ref);
    return was && !sameContact(was, c) ? (
      <Badge tone="amber" size="sm">
        Edited
      </Badge>
    ) : null;
  };

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="grid animate-page-in gap-5" aria-describedby="form-intro">
      <div>
        <p className="text-[12px] font-bold tracking-[0.08em] text-primary uppercase">{link.organisationName}</p>
        <h1 className="mt-1 text-[24px] leading-tight font-extrabold tracking-[-0.02em] text-heading sm:text-[28px]">Check your company details</h1>
        <p id="form-intro" className="mt-2 text-[14px] leading-relaxed text-ink-2">
          This is what we have on file for <strong className="font-semibold text-heading">{link.company.name}</strong>. Correct anything that is out of date,
          add new people and remove anyone who has left. Our team checks the changes before they are applied. Fields marked{' '}
          <span className="text-danger">*</span> are required.
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-muted">
          <Clock aria-hidden className="size-3.5" />
          This link works once and expires on {formatDate(link.expiresAt)}.
        </p>
      </div>

      <Honeypot value={v.fax} onChange={(fax) => setValues((x) => (x ? { ...x, fax } : x))} />
      <CompanySection v={v} set={set} errors={errors} />
      <AddressSection v={v} set={set} errors={errors} />

      <Section
        step={3}
        icon={<UsersRound />}
        title="Contacts"
        description={
          link.supportedUsers
            ? `Everyone who may raise support requests. Your support covers ${link.supportedUsers} ${link.supportedUsers === 1 ? 'user' : 'users'}. Remove people who have left; they keep their history with us.`
            : 'Everyone who may raise support requests. Remove people who have left; they keep their history with us.'
        }
      >
        <OverUsersNotice listed={v.contacts.length} limit={link.supportedUsers}>
          You’ve listed {v.contacts.length} people, but your support covers {link.supportedUsers}. Remove people who won’t need support, or send the form and
          we’ll contact you about adding users.
        </OverUsersNotice>
        <ContactList
          contacts={v.contacts}
          onChange={(contacts, errorKeys) => set('contacts', contacts, errorKeys)}
          errors={errors}
          max={MAX_CONTACTS}
          numberFrom={1}
          fileBase={v.name}
          badge={badge}
          emptyText="No contacts. Add at least one person we can reach."
          hint="You can also export this list, update it in Excel and import it again."
        />
        {removed.length > 0 && (
          <div className="min-w-0 rounded-md border border-dashed border-line px-3.5 py-3">
            <p className="text-[12.5px] font-semibold text-ink-2">
              Removing {removed.length} {removed.length === 1 ? 'contact' : 'contacts'}
            </p>
            <ul className="mt-1.5 grid grid-cols-1 gap-1">
              {removed.map((c) => (
                <li key={c.ref} className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[13px] text-muted line-through">
                    {c.name}
                    {c.email ? ` · ${c.email}` : ''}
                  </span>
                  <Button size="sm" variant="ghost" className="shrink-0" icon={<Undo2 />} onClick={() => set('contacts', [...v.contacts, c], ['contacts'])}>
                    Undo
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <FinishSection
        notes={v.notes}
        onNotes={(notes) => set('notes', notes, ['notes'])}
        notesHint="Optional. For example, why a contact changed or who should be our main contact."
        confirmed={v.confirmed}
        onConfirmed={(c) => set('confirmed', c, ['confirmed'])}
        confirmDescription={`and that ${link.organisationName} may use them to update our support account.`}
        errors={errors}
        submitError={submitError}
        submitting={submitting}
      />
    </form>
  );
}
