/**
 * Security settings from environment variables. Development defaults keep the demo running without setup;
 * production refuses to start until real values are set (see the README).
 */
import { randomBytes } from 'node:crypto';

export const production = process.env.NODE_ENV === 'production';

export const DEV_DEMO_PASSWORD = 'demo1234';

/**
 * Demo sign-in helpers: the account list on the sign-in page and the simulated Microsoft 365 sign-in (which trusts
 * the email address alone). Local development only; never in production.
 */
export const demoLoginEnabled = !production && process.env.HELPDESK_DEMO_LOGIN !== 'off';

/**
 * The account list alone (names, emails and roles of the demo accounts), for a review deployment's sign-in picker:
 * HELPDESK_DEMO_ACCOUNTS=on. It signs nobody in; the password is still required.
 */
export const demoAccountsListed = demoLoginEnabled || process.env.HELPDESK_DEMO_ACCOUNTS === 'on';

/** Signs file links so they expire; a random value per start when unset (links then end on restart) */
export const fileSecret = process.env.HELPDESK_FILE_SECRET?.trim() || randomBytes(32).toString('base64url');
