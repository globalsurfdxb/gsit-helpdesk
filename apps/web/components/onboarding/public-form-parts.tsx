'use client';

/**
 * Pieces shared by the public client forms (onboarding and details update). Like the forms, they must
 * stay separate from the agent app: only shared schemas, UI components and the contact import here.
 */
import { type Address, type ImportedContact } from '@helpdesk/api';
import { Alert, Button, Checkbox, Field, IconButton, Input, MultiCombobox, Skeleton, StatusState, Textarea } from '@helpdesk/ui';
import { Building2, CheckCircle2, ChevronDown, Clock, Download, FileUp, LinkIcon, MapPin, Plus, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ContactExportMenu, ContactImportDialog, downloadContactTemplate } from './contact-import';

export interface ContactForm {
  /** Stable key for the list (contacts can be removed or imported) */
  uid: number;
  /** Set for a contact the company already has (details update form) */
  ref?: string | null;
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
  jobTitle: string;
}

export interface CompanyValues {
  name: string;
  website: string;
  phone: string;
  domains: string[];
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
}

/** Sets one value and clears the errors under the given keys */
export type SetValue<V> = <K extends keyof V>(key: K, value: V[K], errorKeys?: string[]) => void;

let nextUid = 1;
export const emptyContact = (): ContactForm => ({ uid: nextUid++, name: '', email: '', phone: '', whatsapp: '', jobTitle: '' });
export const fromImport = (c: ImportedContact): ContactForm => ({ ...c, uid: nextUid++ });
export const toContactForm = (c: {
  ref?: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  jobTitle: string | null;
}) => ({
  uid: nextUid++,
  ref: c.ref ?? null,
  name: c.name,
  email: c.email ?? '',
  phone: c.phone ?? '',
  whatsapp: c.whatsapp ?? '',
  jobTitle: c.jobTitle ?? '',
});
export const contactInput = (c: ContactForm) => ({ name: c.name, email: c.email, phone: c.phone, whatsapp: c.whatsapp, jobTitle: c.jobTitle });
export const companyInput = (v: CompanyValues) => ({
  name: v.name,
  website: v.website,
  phone: v.phone,
  domains: v.domains,
  address: { line1: v.line1, line2: v.line2, city: v.city, state: v.state, country: v.country, postalCode: v.postalCode } satisfies Address,
});
const isFilled = (c: ContactForm) => Boolean(c.name.trim() || c.email.trim() || c.phone.trim() || c.whatsapp.trim());

/** From this many contacts, the list shows compact rows that open for editing */
const COMPACT_FROM = 10;
const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/** Moves focus to the first field with an error, in page order */
export function focusFirstError(form: HTMLFormElement | null) {
  const el = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
}

export function Section({
  step,
  icon,
  title,
  description,
  children,
}: {
  step: number;
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`step-${step}`} className="rounded-lg border border-line bg-surface shadow-card">
      <header className="flex items-start gap-3 border-b border-line-soft px-4 py-3.5 sm:px-6">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-md bg-primary-50 text-primary [&_svg]:size-4">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 id={`step-${step}`} className="text-[14.5px] font-bold text-heading">
            <span className="sr-only">Step {step}: </span>
            {title}
          </h2>
          {description && <p className="mt-0.5 text-[12.5px] text-muted">{description}</p>}
        </div>
      </header>
      {/* grid-cols-1 lets the column shrink to the screen: long names in compact rows must truncate, not widen the page */}
      <div className="grid grid-cols-1 gap-4 px-4 py-4 sm:px-6 sm:py-5">{children}</div>
    </section>
  );
}

export const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;

export function ContactFields({
  value,
  onChange,
  errors,
  prefix,
  emailRequired,
}: {
  value: ContactForm;
  onChange: (c: ContactForm) => void;
  errors: Record<string, string>;
  prefix: string;
  emailRequired?: boolean;
}) {
  const field = (
    key: 'name' | 'email' | 'phone' | 'whatsapp' | 'jobTitle',
    label: string,
    props: { type?: string; autoComplete?: string; placeholder?: string; required?: boolean; hint?: string } = {},
  ) => (
    <Field label={label} required={props.required} error={errors[`${prefix}.${key}`]} hint={props.hint}>
      <Input
        type={props.type}
        autoComplete={props.autoComplete}
        placeholder={props.placeholder}
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
      />
    </Field>
  );
  return (
    <>
      <Grid>
        {field('name', 'Full name', { autoComplete: 'name', required: true })}
        {field('jobTitle', 'Job title', { autoComplete: 'organization-title' })}
      </Grid>
      {field('email', 'Email', {
        type: 'email',
        autoComplete: 'email',
        placeholder: 'name@company.com',
        required: emailRequired,
        hint: emailRequired ? undefined : 'Add an email, phone or WhatsApp number.',
      })}
      <Grid>
        {field('phone', 'Phone', { type: 'tel', autoComplete: 'tel', placeholder: '+971 50 123 4567' })}
        {field('whatsapp', 'WhatsApp', { type: 'tel', placeholder: '+971 50 123 4567' })}
      </Grid>
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return <div className="animate-page-in rounded-lg border border-line bg-surface shadow-card">{children}</div>;
}

export function FormLoading() {
  return (
    <div aria-busy="true" aria-label="Loading the form" className="grid gap-4">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/** The link can't be used: unknown, expired or withdrawn; already submitted; or the server couldn't be reached */
export function LinkProblem({ kind, message }: { kind: 'unavailable' | 'used' | 'failed'; message?: string }) {
  const content = {
    unavailable: {
      icon: LinkIcon,
      tone: 'warning' as const,
      title: 'This link isn’t valid',
      description: 'It may have expired or been withdrawn. Ask your contact at GS IT Remote Support to send you a new link.',
    },
    used: {
      icon: CheckCircle2,
      tone: 'success' as const,
      title: 'This form has already been submitted',
      description: 'We have your details and our team is reviewing them. If something needs changing, reply to the email you received from us.',
    },
    failed: { icon: Clock, tone: 'warning' as const, title: 'We couldn’t open the form', description: message ?? '' },
  }[kind];
  return (
    <Shell>
      <StatusState
        as="h1"
        icon={content.icon}
        tone={content.tone}
        title={content.title}
        description={content.description}
        actions={
          kind === 'failed' ? (
            <Button variant="primary" onClick={() => window.location.reload()}>
              Try again
            </Button>
          ) : undefined
        }
      />
    </Shell>
  );
}

export function Submitted({ reference, description }: { reference: string; description: string }) {
  return (
    <Shell>
      <StatusState
        as="h1"
        icon={CheckCircle2}
        tone="success"
        code={`Reference ${reference}`}
        title="Thanks, we’ve received your details"
        description={description}
      />
    </Shell>
  );
}

/** Off-screen and skipped by keyboard and screen readers; only bots fill it in */
export function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
      <label htmlFor="fax">Fax number</label>
      <input id="fax" name="fax" tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function CompanySection<V extends CompanyValues>({
  v,
  set,
  errors,
  step = 1,
  children,
}: {
  v: V;
  set: SetValue<V>;
  errors: Record<string, string>;
  step?: number;
  /** More fields at the end of the section */
  children?: ReactNode;
}) {
  const s = set as SetValue<CompanyValues>;
  return (
    <Section step={step} icon={<Building2 />} title="Company" description="Your organisation’s legal or trading name and how to reach it.">
      <Field label="Company name" required error={errors['company.name']}>
        <Input autoComplete="organization" value={v.name} onChange={(e) => s('name', e.target.value)} />
      </Field>
      <Grid>
        <Field label="Website" error={errors['company.website']}>
          <Input inputMode="url" autoComplete="url" placeholder="example.com" value={v.website} onChange={(e) => s('website', e.target.value)} />
        </Field>
        <Field label="Main phone" error={errors['company.phone']}>
          <Input type="tel" autoComplete="tel" placeholder="+971 4 123 4567" value={v.phone} onChange={(e) => s('phone', e.target.value)} />
        </Field>
      </Grid>
      <Field
        label="Email domains"
        hint="The part after @ in your staff email addresses, e.g. example.com. Press Enter after each one."
        error={errors['company.domains'] ?? Object.entries(errors).find(([k]) => k.startsWith('company.domains.'))?.[1]}
      >
        <MultiCombobox
          options={[]}
          values={v.domains}
          onChange={(d) => s('domains', d)}
          creatable
          normaliseCreated={(t) => {
            const d = t.trim().toLowerCase().replace(/^.*@/, '');
            return DOMAIN.test(d) ? d : null;
          }}
          placeholder="example.com"
        />
      </Field>
      {children}
    </Section>
  );
}

/** "31 people listed, over the 30 users entered": a warning only, the request can still be sent */
export function OverUsersNotice({ listed, limit, children }: { listed: number; limit: number | null; children: ReactNode }) {
  if (limit === null || listed <= limit) return null;
  return <Alert tone="warning">{children}</Alert>;
}

/** A positive whole number typed in a field, or null */
export const typedCount = (value: string) => (/^\d+$/.test(value.trim()) && Number(value) > 0 ? Number(value) : null);

export function AddressSection<V extends CompanyValues>({
  v,
  set,
  errors,
  step = 2,
}: {
  v: V;
  set: SetValue<V>;
  errors: Record<string, string>;
  step?: number;
}) {
  const s = set as SetValue<CompanyValues>;
  const line = (key: 'line1' | 'line2' | 'city' | 'state' | 'country' | 'postalCode', label: string, autoComplete: string, placeholder?: string) => (
    <Field label={label} error={errors[`company.address.${key}`]}>
      <Input autoComplete={autoComplete} placeholder={placeholder} value={v[key]} onChange={(e) => s(key, e.target.value, [`company.address.${key}`])} />
    </Field>
  );
  return (
    <Section step={step} icon={<MapPin />} title="Address" description="Where our engineers would visit, if needed.">
      {line('line1', 'Address line 1', 'address-line1', 'Building, street')}
      {line('line2', 'Address line 2', 'address-line2', 'Office, floor, area')}
      <Grid>
        {line('city', 'City', 'address-level2')}
        {line('state', 'State / emirate', 'address-level1')}
        {line('country', 'Country', 'country-name')}
        {line('postalCode', 'Postal code', 'postal-code')}
      </Grid>
    </Section>
  );
}

/**
 * An editable list of contacts with import from CSV or Excel, export and a template. Long lists collapse
 * to one line per contact; rows with errors stay open. Errors are keyed `contacts.<index>.<field>`.
 */
export function ContactList({
  contacts,
  onChange,
  errors,
  max,
  numberFrom,
  fileBase,
  reservedEmails = [],
  badge,
  emptyText = 'No other contacts added.',
  hint = 'Have a list already? Import a CSV or Excel file with columns for name, email, phone, WhatsApp and job title.',
}: {
  contacts: ContactForm[];
  /** errorKeys: the error keys to clear */
  onChange: (contacts: ContactForm[], errorKeys: string[]) => void;
  errors: Record<string, string>;
  max: number;
  /** The number shown for the first contact in the list */
  numberFrom: number;
  fileBase: string;
  reservedEmails?: string[];
  /** A label next to a contact's number, e.g. "New" */
  badge?: (c: ContactForm) => ReactNode;
  emptyText?: string;
  hint?: string;
}) {
  const [importing, setImporting] = useState(false);
  /** Compact rows that are open for editing */
  const [openRows, setOpenRows] = useState<Set<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const left = max - contacts.length;
  const compact = contacts.length > COMPACT_FROM;
  const rowHasError = (i: number) => Object.keys(errors).some((k) => k.startsWith(`contacts.${i}.`));
  const toggleRow = (uid: number) =>
    setOpenRows((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  const remove = (i: number) =>
    onChange(
      contacts.filter((_, j) => j !== i),
      ['contacts'],
    );
  const importContacts = (list: ImportedContact[], replace: boolean) => {
    const added = list.map(fromImport);
    // Empty "Add a contact" rows are dropped rather than left above the imported ones
    const kept = replace ? [] : contacts.filter(isFilled);
    onChange([...kept, ...added], ['contacts']);
    setOpenRows(new Set());
    setNotice(`${added.length} ${added.length === 1 ? 'contact' : 'contacts'} imported. Check them below before you submit.`);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={<FileUp />} onClick={() => setImporting(true)}>
          Import from file
        </Button>
        <ContactExportMenu contacts={contacts} fileBase={fileBase} />
        <Button variant="ghost" icon={<Download />} onClick={() => void downloadContactTemplate()}>
          Template
        </Button>
        {contacts.length > 1 && (
          <Button variant="ghost" className="sm:ml-auto" icon={<Trash2 />} onClick={() => onChange([], ['contacts'])}>
            Remove all
          </Button>
        )}
      </div>
      <p className="-mt-1 text-[12.5px] text-muted">{hint}</p>
      {notice && (
        <Alert
          tone="success"
          action={
            <IconButton label="Dismiss" size="sm" onClick={() => setNotice(null)}>
              <X />
            </IconButton>
          }
        >
          {notice}
        </Alert>
      )}
      {contacts.length === 0 && <p className="text-[13px] text-muted">{emptyText}</p>}
      {compact && <p className="text-[12.5px] text-muted">{contacts.length} contacts. Open a row to edit it; rows with a problem open on their own.</p>}
      {contacts.map((c, i) => {
        const n = i + numberFrom;
        const mark = badge?.(c);
        return compact && !openRows.has(c.uid) && !rowHasError(i) ? (
          <div key={c.uid} className="flex items-center gap-2 rounded-md border border-line-soft bg-subtle/60 py-1.5 pr-1.5 pl-3.5">
            <button
              type="button"
              onClick={() => toggleRow(c.uid)}
              aria-expanded={false}
              aria-label={`Edit contact ${n}: ${c.name || 'no name'}`}
              className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left"
            >
              <span className="w-6 shrink-0 text-[12px] text-faint tabular-nums">{n}</span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[13px] font-semibold text-heading">{c.name || 'No name'}</span>
                  {mark}
                </span>
                <span className="block truncate text-[12px] text-muted">{[c.email, c.phone || c.whatsapp, c.jobTitle].filter(Boolean).join(' · ') || '—'}</span>
              </span>
              <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
            </button>
            <IconButton label={`Remove contact ${n}`} size="sm" onClick={() => remove(i)}>
              <Trash2 />
            </IconButton>
          </div>
        ) : (
          <fieldset key={c.uid} className="grid gap-4 rounded-md border border-line-soft bg-subtle/60 p-3.5 sm:p-4">
            {/* The legend must be the fieldset's first child to name the group */}
            <legend className="sr-only">Contact {n}</legend>
            <div className="flex items-center justify-between gap-2">
              <p aria-hidden className="flex items-center gap-2 text-[13px] font-bold text-heading">
                Contact {n}
                {mark}
              </p>
              <span className="flex items-center gap-1">
                {compact && !rowHasError(i) && (
                  <Button size="sm" variant="ghost" onClick={() => toggleRow(c.uid)}>
                    Done
                  </Button>
                )}
                <IconButton label={`Remove contact ${n}`} size="sm" onClick={() => remove(i)}>
                  <Trash2 />
                </IconButton>
              </span>
            </div>
            <ContactFields
              value={c}
              onChange={(x) =>
                onChange(
                  contacts.map((y, j) => (j === i ? x : y)),
                  [`contacts.${i}`],
                )
              }
              errors={errors}
              prefix={`contacts.${i}`}
            />
          </fieldset>
        );
      })}
      {errors.contacts && <p className="text-[12px] font-medium text-danger">{errors.contacts}</p>}
      <div>
        <Button
          icon={<Plus />}
          disabled={left <= 0}
          onClick={() => {
            const added = emptyContact();
            onChange([...contacts, added], []);
            // In a long list the new contact opens for editing straight away
            setOpenRows((prev) => new Set(prev).add(added.uid));
          }}
        >
          Add a contact
        </Button>
        {left <= 0 && <p className="mt-1.5 text-[12px] text-muted">You’ve added the most contacts this form allows. We can add more later.</p>}
      </div>
      <ContactImportDialog open={importing} onClose={() => setImporting(false)} existing={contacts} reservedEmails={reservedEmails} onImport={importContacts} />
    </>
  );
}

/** Notes, the confirmation box and the submit button */
export function FinishSection({
  notes,
  onNotes,
  notesHint,
  confirmed,
  onConfirmed,
  confirmDescription,
  errors,
  submitError,
  submitting,
}: {
  notes: string;
  onNotes: (v: string) => void;
  notesHint: string;
  confirmed: boolean;
  onConfirmed: (v: boolean) => void;
  confirmDescription: string;
  errors: Record<string, string>;
  submitError: string | null;
  submitting: boolean;
}) {
  return (
    <section aria-label="Notes and confirmation" className="grid gap-4 rounded-lg border border-line bg-surface px-4 py-4 shadow-card sm:px-6 sm:py-5">
      <Field label="Anything else we should know?" hint={`${notesHint} ${1000 - notes.length} characters left.`} error={errors.notes}>
        <Textarea rows={4} maxLength={1000} value={notes} onChange={(e) => onNotes(e.target.value)} />
      </Field>
      <div>
        <Checkbox
          checked={confirmed}
          onChange={(e) => onConfirmed(e.target.checked)}
          aria-invalid={errors.confirmed ? true : undefined}
          aria-describedby={errors.confirmed ? 'confirm-error' : undefined}
          label="I confirm these details are correct"
          description={confirmDescription}
        />
        {errors.confirmed && (
          <p id="confirm-error" className="mt-1.5 pl-7 text-[12px] font-medium text-danger">
            {errors.confirmed}
          </p>
        )}
      </div>
      {submitError && <Alert tone="danger">{submitError}</Alert>}
      {Object.keys(errors).length > 0 && !submitError && (
        <p role="status" className="text-[12.5px] font-medium text-danger">
          Please fix the highlighted fields.
        </p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12px] text-muted">You can only submit this form once.</p>
        <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full sm:w-auto">
          Submit details
        </Button>
      </div>
    </section>
  );
}
