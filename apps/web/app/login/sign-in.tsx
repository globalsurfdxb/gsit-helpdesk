'use client';

import { loginSchema, type DemoAccount, type Session } from '@helpdesk/api';
import { Alert, Avatar, Button, cn, Drawer, GsLogo, MicrosoftLogo, Picker, Skeleton, Spinner } from '@helpdesk/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, ChevronDown, Eye, EyeOff, Lock, Mail, MessagesSquare, ShieldCheck, Timer, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { check, errorMessage } from '@/lib/errors';

/**
 * Demo sign-in helpers (account picker, shared password, simulated Microsoft 365 sign-in): development only, unless a
 * demo deployment sets NEXT_PUBLIC_HELPDESK_DEMO_LOGIN=on. Fixed at build time, so production bundles leave them out.
 */
const DEV = process.env.NODE_ENV !== 'production';
/** The account picker. A review deployment keeps it (NEXT_PUBLIC_HELPDESK_DEMO_LOGIN=on), but it then fills the email only. */
const SHOW_DEMO_PICKER = DEV || process.env.NEXT_PUBLIC_HELPDESK_DEMO_LOGIN === 'on';
/** The review guide (/guide) is on unless the build turns it off */
const SHOW_GUIDE = process.env.NEXT_PUBLIC_HELPDESK_GUIDE !== 'off';
/**
 * Filled in by the picker: demo1234 in development. A review site may set NEXT_PUBLIC_HELPDESK_DEMO_PASSWORD to the
 * API's HELPDESK_DEMO_PASSWORD; it is then readable in the site's code, so anyone with the link can sign in. Leave it
 * empty and the picker fills the email only. Remove it before real use.
 */
const DEMO_PASSWORD = DEV ? 'demo1234' : (SHOW_DEMO_PICKER && process.env.NEXT_PUBLIC_HELPDESK_DEMO_PASSWORD) || null;
/** The simulated Microsoft sign-in trusts the email alone, so it never leaves development. */
const SHOW_SIMULATED_SSO = DEV;

const SLIDES = [
  {
    icon: MessagesSquare,
    title: 'Every request, one queue',
    text: 'Emails to the support mailbox and chats from WhatsApp and the website become tickets automatically.',
  },
  {
    icon: Users,
    title: 'Work together, live',
    text: 'See who else is viewing or replying to a ticket, share private notes and merge duplicates in a click.',
  },
  {
    icon: Timer,
    title: 'SLAs and time, tracked',
    text: 'Round-robin assignment, SLA countdowns and a running timer per agent keep every client on target.',
  },
];

/** Only same-site paths are allowed as a return address. */
function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/tickets';
}

function Carousel() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % SLIDES.length), 6000);
    return () => window.clearInterval(id);
  }, []);
  const slide = SLIDES[index]!;
  const Icon = slide.icon;
  return (
    <div className="relative hidden flex-col justify-between overflow-hidden bg-linear-155 from-[#141d3f] via-primary via-62% to-[#3d62d0] p-9 text-white md:flex">
      <div aria-hidden className="absolute -top-24 -right-24 size-72 rounded-full bg-white/6" />
      <div aria-hidden className="absolute -bottom-32 -left-16 size-80 rounded-full bg-white/5" />
      <div className="relative flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-white/70 uppercase">
        <ShieldCheck className="size-4" aria-hidden />
        IT Remote Support
      </div>
      <div key={index} className="relative animate-page-in" aria-live="polite">
        <span className="mb-5 grid size-12 place-items-center rounded-lg bg-white/12 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]">
          <Icon className="size-6" aria-hidden />
        </span>
        <h2 className="text-[22px] leading-tight font-extrabold tracking-[-0.02em] text-white">{slide.title}</h2>
        <p className="mt-2.5 max-w-sm text-[13.5px] leading-relaxed text-white/75">{slide.text}</p>
      </div>
      <div className="relative flex gap-2" role="group" aria-label="Slides">
        {SLIDES.map((s, i) => (
          <button
            key={s.title}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Show slide ${i + 1}: ${s.title}`}
            aria-current={i === index}
            className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70')}
          />
        ))}
      </div>
    </div>
  );
}

function SignInField({
  label,
  icon,
  error,
  aside,
  children,
}: {
  label: string;
  icon: ReactNode;
  error?: string;
  aside?: ReactNode;
  children: (id: string, describedBy?: string) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-[12.5px] font-semibold text-ink-2">
          {label}
        </label>
      </div>
      <div
        className={cn(
          'flex h-11 items-center gap-2.5 rounded-md border bg-surface px-3.5 transition focus-within:border-primary focus-within:shadow-ring',
          error ? 'border-danger' : 'border-field hover:border-field-hover',
        )}
      >
        <span className="text-faint [&_svg]:size-4">{icon}</span>
        {children(id, error ? errorId : undefined)}
        {aside}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-[12px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function SignIn() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const { status, startSession } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'password' | 'microsoft' | null>(null);
  const [picker, setPicker] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  const demo = useQuery({ queryKey: ['auth', 'demo-accounts'], queryFn: api.auth.demoAccounts, staleTime: Infinity, retry: 1, enabled: SHOW_DEMO_PICKER });
  // The selected demo account follows the email field, so typing another address clears it
  const demoAccount = demo.data?.find((a) => a.email === email) ?? null;

  useEffect(() => {
    if (status === 'signed-in') router.replace(next);
  }, [status, router, next]);

  const finish = (s: Session) => {
    startSession(s);
    router.replace(next);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = check(loginSchema, { email, password });
    if (!parsed.ok) return setErrors(parsed.errors);
    setErrors({});
    setBusy('password');
    try {
      finish(await api.auth.login(parsed.data));
    } catch (err) {
      setFormError(errorMessage(err));
      setBusy(null);
    }
  };

  const signInWithMicrosoft = async (account: DemoAccount) => {
    setFormError(null);
    setBusy('microsoft');
    try {
      finish(await api.auth.microsoft(account.email));
    } catch (err) {
      setPicker(false);
      setFormError(errorMessage(err));
      setBusy(null);
    }
  };

  const fillDemo = (account: DemoAccount) => {
    setEmail(account.email);
    setErrors({});
    setFormError(null);
    if (DEMO_PASSWORD) setPassword(DEMO_PASSWORD);
    else {
      // Review site: the reviewer types the password they were given
      setPassword('');
      // After the picker has closed and handed focus back to its button
      window.setTimeout(() => passwordRef.current?.focus(), 150);
    }
  };

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-[#eff1f5] px-4 py-8">
      <div aria-hidden className="absolute top-0 left-0 h-[270px] w-[180px] bg-[#f8f9fb] [clip-path:polygon(0_0,100%_0,0_100%)]" />
      <div aria-hidden className="absolute right-0 bottom-0 h-[250px] w-[300px] bg-[#f8f9fb] [clip-path:polygon(100%_0,100%_100%,0_100%,12%_0)]" />

      <main className="relative z-10 grid w-full max-w-[920px] overflow-hidden rounded-xl bg-surface shadow-[0_18px_44px_rgba(26,34,51,.12),0_2px_6px_rgba(26,34,51,.06)] md:grid-cols-[1.05fr_0.95fr]">
        <div aria-hidden className="gs-strip absolute inset-x-0 top-0 z-10 h-1" />
        <div className="min-w-0 px-6 py-8 sm:px-10">
          <GsLogo height={30} />
          <h1 className="mt-6 text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-heading">Sign in</h1>
          <p className="mt-1 text-[13.5px] text-muted">to GSIT Helpdesk with your work account</p>

          {SHOW_SIMULATED_SSO && (
            <>
              <button
                type="button"
                onClick={() => setPicker(true)}
                disabled={busy !== null}
                className="mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-md border border-[#cfd5e1] bg-surface text-[13.5px] font-semibold text-ink transition hover:border-field-hover hover:bg-hover disabled:opacity-60"
              >
                {busy === 'microsoft' ? <Spinner size={18} /> : <MicrosoftLogo />}
                Continue with Microsoft
              </button>

              <div className="my-5 flex items-center gap-3 text-[11px] font-semibold tracking-[0.08em] text-faint">
                <span className="h-px flex-1 bg-line" />
                OR
                <span className="h-px flex-1 bg-line" />
              </div>
            </>
          )}

          <form noValidate onSubmit={onSubmit} className={cn('space-y-3.5', !SHOW_SIMULATED_SSO && 'mt-6')}>
            {formError && <Alert tone="danger">{formError}</Alert>}
            <SignInField label="Work email" icon={<Mail />} error={errors.email}>
              {(id, describedBy) => (
                <input
                  id={id}
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  aria-invalid={Boolean(errors.email) || undefined}
                  aria-describedby={describedBy}
                  className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-faint focus:shadow-none"
                />
              )}
            </SignInField>
            <SignInField
              label="Password"
              icon={<Lock />}
              error={errors.password}
              aside={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="grid size-8 place-items-center rounded-md text-faint hover:bg-primary-50 hover:text-primary"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              }
            >
              {(id, describedBy) => (
                <input
                  id={id}
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(errors.password) || undefined}
                  aria-describedby={describedBy}
                  className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none focus:shadow-none"
                />
              )}
            </SignInField>
            <Button type="submit" variant="primary" size="lg" className="mt-1 w-full" loading={busy === 'password'} disabled={busy === 'microsoft'}>
              Sign in
              <ArrowRight />
            </Button>
          </form>

          {SHOW_DEMO_PICKER && (
            <section aria-labelledby="demo-title" className="mt-6 border-t border-line pt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <h2 id="demo-title" className="text-[12.5px] font-bold text-heading">
                  Demo accounts
                </h2>
                {!DEMO_PASSWORD && <p className="text-[11.5px] text-muted">Then enter the review password you were given</p>}
              </div>
              {demo.isError ? (
                <p className="mt-2 text-[12px] text-danger">
                  {DEV ? 'Cannot reach the API. Start it with “npm run dev”.' : 'The account list could not be loaded. Type your email instead.'}
                </p>
              ) : demo.isPending ? (
                <Skeleton className="mt-2 h-11 rounded-md" />
              ) : (
                <Picker
                  label="Demo account"
                  className="flex w-full"
                  options={(demo.data ?? []).map((a) => ({
                    value: a.email,
                    label: a.name,
                    description: a.email,
                    keywords: a.roleName,
                    group: a.roleName,
                    leading: <Avatar name={a.name} size={26} />,
                  }))}
                  value={demoAccount?.email ?? null}
                  onChange={(value) => {
                    const account = demo.data?.find((a) => a.email === value);
                    if (account) fillDemo(account);
                  }}
                  width={360}
                  searchPlaceholder="Search by name or role"
                  trigger={(props, { open }) => (
                    <button
                      type="button"
                      {...props}
                      className={cn(
                        'mt-2 flex h-11 w-full items-center gap-2.5 rounded-md border bg-surface px-3 text-left transition',
                        open ? 'border-primary shadow-ring' : 'border-field hover:border-field-hover',
                      )}
                    >
                      {demoAccount ? (
                        <>
                          <Avatar name={demoAccount.name} size={26} />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                            {demoAccount.name} <span className="font-medium text-muted">· {demoAccount.roleName}</span>
                          </span>
                        </>
                      ) : (
                        <>
                          <Users aria-hidden className="size-4 shrink-0 text-faint" />
                          <span className="min-w-0 flex-1 truncate text-[13px] text-faint">
                            {DEMO_PASSWORD ? 'Choose a demo account to fill the form' : 'Choose an account to fill the email'}
                          </span>
                        </>
                      )}
                      <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted transition', open && 'rotate-180')} />
                    </button>
                  )}
                />
              )}
            </section>
          )}

          {SHOW_GUIDE && (
            <p className="mt-6 flex items-center justify-center gap-1.5 text-[12.5px] text-muted">
              <BookOpen aria-hidden className="size-3.5" />
              New to this review?
              <Link href="/guide" className="font-semibold text-primary hover:underline">
                Read the review guide
              </Link>
            </p>
          )}
        </div>
        <Carousel />
      </main>

      <Drawer
        open={picker}
        onClose={() => setPicker(false)}
        variant="modal"
        busy={busy === 'microsoft'}
        title="Choose your work account"
        description="Microsoft 365 single sign-on is simulated in this demo. Pick the account to continue as."
      >
        <ul className="space-y-2">
          {demo.data?.map((a) => (
            <li key={a.email}>
              <button
                type="button"
                onClick={() => signInWithMicrosoft(a)}
                disabled={busy === 'microsoft'}
                className="flex w-full items-center gap-3 rounded-lg border border-line px-3.5 py-3 text-left transition hover:border-primary-100 hover:bg-primary-50 disabled:opacity-60"
              >
                <Avatar name={a.name} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-ink">{a.name}</span>
                  <span className="block truncate text-[12px] text-muted">{a.email}</span>
                </span>
                <span className="text-[11.5px] font-semibold text-primary">{a.roleName}</span>
              </button>
            </li>
          ))}
        </ul>
      </Drawer>
    </div>
  );
}
