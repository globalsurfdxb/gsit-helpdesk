'use client';

/**
 * The public onboarding form a client opens from a link. It must stay separate from the agent app:
 * import only the public client, shared schemas and UI components here, never the session client
 * (lib/api), auth, queries or app components.
 */
import {
  ApiError,
  formatDate,
  MAX_ONBOARDING_CONTACTS,
  onboardingSubmissionSchema,
  type OnboardingSubmissionInput,
  type PublicOnboardingLink,
} from '@helpdesk/api';
import { Alert, Button, Checkbox, cn, Field, IconButton, Input, MultiCombobox, Skeleton, StatusState, Textarea } from '@helpdesk/ui';
import { Building2, CheckCircle2, Clock, LinkIcon, MapPin, Plus, Trash2, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { check, errorMessage } from '@/lib/errors';
import { publicOnboarding } from '@/lib/public-api';

interface ContactForm {
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
  jobTitle: string;
}

interface FormValues {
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
  primary: ContactForm;
  contacts: ContactForm[];
  notes: string;
  confirmed: boolean;
  /** Honeypot: hidden from people, filled in by bots */
  fax: string;
}

const emptyContact = (): ContactForm => ({ name: '', email: '', phone: '', whatsapp: '', jobTitle: '' });
const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/;

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; link: PublicOnboardingLink }
  | { kind: 'unavailable' }
  | { kind: 'used' }
  | { kind: 'failed'; message: string }
  | { kind: 'done'; reference: string; organisationName: string };

function toInput(v: FormValues): OnboardingSubmissionInput {
  const contact = (c: ContactForm) => ({ name: c.name, email: c.email, phone: c.phone, whatsapp: c.whatsapp, jobTitle: c.jobTitle });
  return {
    company: {
      name: v.name,
      website: v.website,
      phone: v.phone,
      domains: v.domains,
      address: { line1: v.line1, line2: v.line2, city: v.city, state: v.state, country: v.country, postalCode: v.postalCode },
    },
    primaryContact: contact(v.primary),
    contacts: v.contacts.map(contact),
    notes: v.notes,
    confirmed: v.confirmed as true,
    fax: v.fax,
  };
}

/** Moves focus to the first field with an error, in page order */
function focusFirstError(form: HTMLFormElement | null) {
  const el = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
}

function Section({ step, icon, title, description, children }: { step: number; icon: ReactNode; title: string; description?: string; children: ReactNode }) {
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
      <div className="grid gap-4 px-4 py-4 sm:px-6 sm:py-5">{children}</div>
    </section>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;

function ContactFields({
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
    key: keyof ContactForm,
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

function Shell({ children }: { children: ReactNode }) {
  return <div className="animate-page-in rounded-lg border border-line bg-surface shadow-card">{children}</div>;
}

export function OnboardingForm({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [v, setValues] = useState<FormValues>({
    name: '',
    website: '',
    phone: '',
    domains: [],
    line1: '',
    line2: '',
    city: '',
    state: '',
    country: 'United Arab Emirates',
    postalCode: '',
    primary: emptyContact(),
    contacts: [],
    notes: '',
    confirmed: false,
    fax: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let live = true;
    publicOnboarding
      .get(token)
      .then((link) => {
        if (!live) return;
        setPhase({ kind: 'ready', link });
        if (link.prefillName) setValues((x) => (x.name ? x : { ...x, name: link.prefillName! }));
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
    setValues((x) => ({ ...x, [key]: value }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(next)) if (errorKeys.some((p) => k === p || k.startsWith(`${p}.`))) delete next[k];
      return next;
    });
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (phase.kind !== 'ready') return;
    setSubmitError(null);
    const result = check(onboardingSubmissionSchema, toInput(v));
    if (!result.ok) {
      setErrors(result.errors);
      requestAnimationFrame(() => focusFirstError(formRef.current));
      return;
    }
    setSubmitting(true);
    try {
      const receipt = await publicOnboarding.submit(token, toInput(v));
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

  if (phase.kind === 'loading') {
    return (
      <div aria-busy="true" aria-label="Loading the form" className="grid gap-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (phase.kind === 'unavailable' || phase.kind === 'used' || phase.kind === 'failed') {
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
      failed: {
        icon: Clock,
        tone: 'warning' as const,
        title: 'We couldn’t open the form',
        description: phase.kind === 'failed' ? phase.message : '',
      },
    }[phase.kind];
    return (
      <Shell>
        <StatusState
          as="h1"
          icon={content.icon}
          tone={content.tone}
          title={content.title}
          description={content.description}
          actions={
            phase.kind === 'failed' ? (
              <Button variant="primary" onClick={() => window.location.reload()}>
                Try again
              </Button>
            ) : undefined
          }
        />
      </Shell>
    );
  }

  if (phase.kind === 'done') {
    return (
      <Shell>
        <StatusState
          as="h1"
          icon={CheckCircle2}
          tone="success"
          code={`Reference ${phase.reference}`}
          title="Thanks, we’ve received your details"
          description={`The ${phase.organisationName} team will review them and be in touch. Keep the reference above in case you need to contact us about this request.`}
        />
      </Shell>
    );
  }

  const { link } = phase;
  const contactsLeft = MAX_ONBOARDING_CONTACTS - v.contacts.length;
  const setContact = (i: number, c: ContactForm) =>
    set(
      'contacts',
      v.contacts.map((x, j) => (j === i ? c : x)),
      [`contacts.${i}`],
    );

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="grid animate-page-in gap-5" aria-describedby="form-intro">
      <div>
        <p className="text-[12px] font-bold tracking-[0.08em] text-primary uppercase">{link.organisationName}</p>
        <h1 className="mt-1 text-[24px] leading-tight font-extrabold tracking-[-0.02em] text-heading sm:text-[28px]">Tell us about your company</h1>
        <p id="form-intro" className="mt-2 text-[14px] leading-relaxed text-ink-2">
          We use these details to set up your support account. It takes about five minutes. Fields marked <span className="text-danger">*</span> are required.
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-muted">
          <Clock aria-hidden className="size-3.5" />
          This link works once and expires on {formatDate(link.expiresAt)}.
        </p>
      </div>

      {/* Honeypot: off-screen and skipped by keyboard and screen readers; only bots fill it in */}
      <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="fax">Fax number</label>
        <input id="fax" name="fax" tabIndex={-1} autoComplete="off" value={v.fax} onChange={(e) => setValues((x) => ({ ...x, fax: e.target.value }))} />
      </div>

      <Section step={1} icon={<Building2 />} title="Company" description="Your organisation’s legal or trading name and how to reach it.">
        <Field label="Company name" required error={errors['company.name']}>
          <Input autoComplete="organization" value={v.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Grid>
          <Field label="Website" error={errors['company.website']}>
            <Input type="url" autoComplete="url" placeholder="https://example.com" value={v.website} onChange={(e) => set('website', e.target.value)} />
          </Field>
          <Field label="Main phone" error={errors['company.phone']}>
            <Input type="tel" autoComplete="tel" placeholder="+971 4 123 4567" value={v.phone} onChange={(e) => set('phone', e.target.value)} />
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
            onChange={(d) => set('domains', d)}
            creatable
            normaliseCreated={(t) => {
              const d = t.trim().toLowerCase().replace(/^.*@/, '');
              return DOMAIN.test(d) ? d : null;
            }}
            placeholder="example.com"
          />
        </Field>
      </Section>

      <Section step={2} icon={<MapPin />} title="Address" description="Where our engineers would visit, if needed.">
        <Field label="Address line 1" error={errors['company.address.line1']}>
          <Input
            autoComplete="address-line1"
            placeholder="Building, street"
            value={v.line1}
            onChange={(e) => set('line1', e.target.value, ['company.address.line1'])}
          />
        </Field>
        <Field label="Address line 2" error={errors['company.address.line2']}>
          <Input
            autoComplete="address-line2"
            placeholder="Office, floor, area"
            value={v.line2}
            onChange={(e) => set('line2', e.target.value, ['company.address.line2'])}
          />
        </Field>
        <Grid>
          <Field label="City" error={errors['company.address.city']}>
            <Input autoComplete="address-level2" value={v.city} onChange={(e) => set('city', e.target.value, ['company.address.city'])} />
          </Field>
          <Field label="State / emirate" error={errors['company.address.state']}>
            <Input autoComplete="address-level1" value={v.state} onChange={(e) => set('state', e.target.value, ['company.address.state'])} />
          </Field>
          <Field label="Country" error={errors['company.address.country']}>
            <Input autoComplete="country-name" value={v.country} onChange={(e) => set('country', e.target.value, ['company.address.country'])} />
          </Field>
          <Field label="Postal code" error={errors['company.address.postalCode']}>
            <Input autoComplete="postal-code" value={v.postalCode} onChange={(e) => set('postalCode', e.target.value, ['company.address.postalCode'])} />
          </Field>
        </Grid>
      </Section>

      <Section step={3} icon={<UserRound />} title="Main contact" description="The person we should talk to about your support account.">
        <ContactFields value={v.primary} onChange={(c) => set('primary', c, ['primaryContact'])} errors={errors} prefix="primaryContact" emailRequired />
      </Section>

      <Section
        step={4}
        icon={<UsersRound />}
        title="Other contacts"
        description={`Optional. Anyone else who may raise support requests (up to ${MAX_ONBOARDING_CONTACTS}).`}
      >
        {v.contacts.length === 0 && <p className="text-[13px] text-muted">No other contacts added.</p>}
        {v.contacts.map((c, i) => (
          <fieldset key={i} className="grid gap-4 rounded-md border border-line-soft bg-subtle/60 p-3.5 sm:p-4">
            {/* The legend must be the fieldset's first child to name the group */}
            <legend className="sr-only">Contact {i + 2}</legend>
            <div className="flex items-center justify-between gap-2">
              <p aria-hidden className="text-[13px] font-bold text-heading">
                Contact {i + 2}
              </p>
              <IconButton
                label={`Remove contact ${i + 2}`}
                size="sm"
                onClick={() =>
                  set(
                    'contacts',
                    v.contacts.filter((_, j) => j !== i),
                    ['contacts'],
                  )
                }
              >
                <Trash2 />
              </IconButton>
            </div>
            <ContactFields value={c} onChange={(x) => setContact(i, x)} errors={errors} prefix={`contacts.${i}`} />
          </fieldset>
        ))}
        {errors.contacts && <p className="text-[12px] font-medium text-danger">{errors.contacts}</p>}
        <div>
          <Button icon={<Plus />} disabled={contactsLeft <= 0} onClick={() => set('contacts', [...v.contacts, emptyContact()], [])}>
            Add a contact
          </Button>
          {contactsLeft <= 0 && <p className="mt-1.5 text-[12px] text-muted">You’ve added the most contacts this form allows. We can add more later.</p>}
        </div>
      </Section>

      <section aria-label="Notes and confirmation" className="grid gap-4 rounded-lg border border-line bg-surface px-4 py-4 shadow-card sm:px-6 sm:py-5">
        <Field
          label="Anything else we should know?"
          hint={`Optional. For example, the number of computers, sites, or when your current support ends. ${1000 - v.notes.length} characters left.`}
          error={errors.notes}
        >
          <Textarea rows={4} maxLength={1000} value={v.notes} onChange={(e) => set('notes', e.target.value, ['notes'])} />
        </Field>
        <div>
          <Checkbox
            checked={v.confirmed}
            onChange={(e) => set('confirmed', e.target.checked, ['confirmed'])}
            aria-invalid={errors.confirmed ? true : undefined}
            aria-describedby={errors.confirmed ? 'confirm-error' : undefined}
            label="I confirm these details are correct"
            description={`and that ${link.organisationName} may use them to set up our support account.`}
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
        <div className={cn('flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between')}>
          <p className="text-[12px] text-muted">You can only submit this form once.</p>
          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full sm:w-auto">
            Submit details
          </Button>
        </div>
      </section>
    </form>
  );
}
