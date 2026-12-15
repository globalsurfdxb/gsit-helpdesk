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
import { Field, Input } from '@helpdesk/ui';
import { Clock, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { check, errorMessage } from '@/lib/errors';
import { publicOnboarding } from '@/lib/public-api';
import {
  AddressSection,
  companyInput,
  CompanySection,
  ContactFields,
  contactInput,
  ContactList,
  emptyContact,
  FinishSection,
  focusFirstError,
  FormLoading,
  Honeypot,
  LinkProblem,
  OverUsersNotice,
  Section,
  Submitted,
  typedCount,
  type CompanyValues,
  type ContactForm,
} from './public-form-parts';

interface FormValues extends CompanyValues {
  /** How many people we support, as typed */
  supportedUsers: string;
  primary: ContactForm;
  contacts: ContactForm[];
  notes: string;
  confirmed: boolean;
  /** Honeypot: hidden from people, filled in by bots */
  fax: string;
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; link: PublicOnboardingLink }
  | { kind: 'unavailable' }
  | { kind: 'used' }
  | { kind: 'failed'; message: string }
  | { kind: 'done'; reference: string; organisationName: string };

function toInput(v: FormValues): OnboardingSubmissionInput {
  return {
    company: { ...companyInput(v), supportedUsers: v.supportedUsers.trim() },
    primaryContact: contactInput(v.primary),
    contacts: v.contacts.map(contactInput),
    notes: v.notes,
    confirmed: v.confirmed as true,
    fax: v.fax,
  };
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
    supportedUsers: '',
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
        const c = link.company;
        if (c) {
          // What the agent entered when creating the company; the client completes or corrects it
          setValues((x) => ({
            ...x,
            name: c.name,
            website: c.website ?? '',
            phone: c.phone ?? '',
            domains: c.domains,
            line1: c.address.line1,
            line2: c.address.line2,
            city: c.address.city,
            state: c.address.state,
            country: c.address.country || x.country,
            postalCode: c.address.postalCode,
            supportedUsers: c.supportedUsers ? String(c.supportedUsers) : '',
          }));
        } else if (link.prefillName) setValues((x) => (x.name ? x : { ...x, name: link.prefillName! }));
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

  if (phase.kind === 'loading') return <FormLoading />;
  if (phase.kind === 'unavailable' || phase.kind === 'used') return <LinkProblem kind={phase.kind} />;
  if (phase.kind === 'failed') return <LinkProblem kind="failed" message={phase.message} />;
  if (phase.kind === 'done') {
    return (
      <Submitted
        reference={phase.reference}
        description={`The ${phase.organisationName} team will review them and be in touch. Keep the reference above in case you need to contact us about this request.`}
      />
    );
  }

  const { link } = phase;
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

      <Honeypot value={v.fax} onChange={(fax) => setValues((x) => ({ ...x, fax }))} />
      <CompanySection v={v} set={set} errors={errors}>
        <Field
          label="Number of users we’ll support"
          required
          hint="Everyone at your company who may contact us for help."
          error={errors['company.supportedUsers']}
        >
          <Input
            inputMode="numeric"
            className="max-w-40"
            placeholder="e.g. 30"
            value={v.supportedUsers}
            onChange={(e) => set('supportedUsers', e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          />
        </Field>
      </CompanySection>
      <AddressSection v={v} set={set} errors={errors} />

      <Section step={3} icon={<UserRound />} title="Main contact" description="The person we should talk to about your support account.">
        <ContactFields value={v.primary} onChange={(c) => set('primary', c, ['primaryContact'])} errors={errors} prefix="primaryContact" emailRequired />
      </Section>

      <Section
        step={4}
        icon={<UsersRound />}
        title="Other contacts"
        description={`Optional. Anyone else who may raise support requests (up to ${MAX_ONBOARDING_CONTACTS}).`}
      >
        <OverUsersNotice listed={v.contacts.length + 1} limit={typedCount(v.supportedUsers)}>
          You’ve listed {v.contacts.length + 1} people, including the main contact, but entered {typedCount(v.supportedUsers)} users to support. Check the
          number of users above, or remove contacts who won’t need support. You can still send the form.
        </OverUsersNotice>
        <ContactList
          contacts={v.contacts}
          onChange={(contacts, errorKeys) => set('contacts', contacts, errorKeys)}
          errors={errors}
          max={MAX_ONBOARDING_CONTACTS}
          numberFrom={2}
          fileBase={v.name}
          reservedEmails={v.primary.email.trim() ? [v.primary.email] : []}
        />
      </Section>

      <FinishSection
        notes={v.notes}
        onNotes={(notes) => set('notes', notes, ['notes'])}
        notesHint="Optional. For example, the number of computers, sites, or when your current support ends."
        confirmed={v.confirmed}
        onConfirmed={(c) => set('confirmed', c, ['confirmed'])}
        confirmDescription={`and that ${link.organisationName} may use them to set up our support account.`}
        errors={errors}
        submitError={submitError}
        submitting={submitting}
      />
    </form>
  );
}
