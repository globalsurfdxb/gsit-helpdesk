/**
 * Where uploaded file bytes live.
 *
 * - memory (default): bytes stay in the server's memory, as in local development.
 * - dropbox (FILE_STORAGE=dropbox): each upload is copied to Dropbox and its bytes leave memory; downloads stream
 *   from Dropbox through the same signed links. Needs DROPBOX_APP_KEY, DROPBOX_APP_SECRET and DROPBOX_REFRESH_TOKEN;
 *   DROPBOX_FOLDER sets the folder (see the README). The short-lived access token is refreshed automatically.
 *
 * An upload never fails because Dropbox is unreachable: the file stays in memory, keeps working, and is copied on
 * the next retry (every 5 minutes). Seeded demo files always stay in memory. File records themselves still live in
 * the in-memory store, so they reset when the server restarts.
 */
import { Readable } from 'node:stream';

/** The part of a file record this module needs. `data` is null once the bytes are in Dropbox. */
export interface StoredFile {
  id: string;
  createdAt: string;
  data: Buffer | null;
}

const DEFAULT_FOLDER = '/gsit-helpdesk';
const RETRY_MS = 5 * 60_000;

const env = (name: string) => process.env[name]?.trim() || '';
const mode = env('FILE_STORAGE').toLowerCase() || 'memory';
export const fileStorage: 'memory' | 'dropbox' = mode === 'dropbox' ? 'dropbox' : 'memory';

const creds = { key: env('DROPBOX_APP_KEY'), secret: env('DROPBOX_APP_SECRET'), refresh: env('DROPBOX_REFRESH_TOKEN') };
/** "/gsit-helpdesk" from "gsit-helpdesk/", "/gsit-helpdesk" or "" */
const folder = `/${(env('DROPBOX_FOLDER') || DEFAULT_FOLDER).replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, DEFAULT_FOLDER);
// Endpoints can be pointed at a stand-in server for tests
const API = env('DROPBOX_API_URL') || 'https://api.dropboxapi.com';
const CONTENT = env('DROPBOX_CONTENT_URL') || 'https://content.dropboxapi.com';

/** Settings that stop the server from starting: storage asked for but not configured */
export function fileStorageProblems(): string[] {
  if (mode !== 'memory' && mode !== 'dropbox') return ['FILE_STORAGE (memory or dropbox)'];
  if (fileStorage === 'memory') return [];
  return [...(creds.key ? [] : ['DROPBOX_APP_KEY']), ...(creds.secret ? [] : ['DROPBOX_APP_SECRET']), ...(creds.refresh ? [] : ['DROPBOX_REFRESH_TOKEN'])];
}

export const fileStorageLabel = () => (fileStorage === 'dropbox' ? `Dropbox (${folder})` : 'memory');

/** Dropbox could not be reached or refused the request */
export class StorageUnavailableError extends Error {}

// ---------------------------------------------------------------------------
// Dropbox API
// ---------------------------------------------------------------------------

let token: { value: string; until: number } | null = null;
let refreshing: Promise<string> | null = null;

function accessToken(): Promise<string> {
  if (token && token.until > Date.now()) return Promise.resolve(token.value);
  refreshing ??= (async () => {
    const res = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: creds.refresh, client_id: creds.key, client_secret: creds.secret }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new StorageUnavailableError(`Dropbox sign-in failed (${res.status})`);
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new StorageUnavailableError('Dropbox sign-in returned no token');
    // Renew 5 minutes early so a request never goes out with a token about to lapse
    token = { value: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 14_400) - 300) * 1000 };
    return token.value;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Dropbox-API-Arg is a header, so the JSON must be ASCII */
const headerJson = (value: unknown) => JSON.stringify(value).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One content call, retried once after an expired token, a rate limit or a server error */
async function contentCall(path: string, arg: unknown, body?: Buffer): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${CONTENT}${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await accessToken()}`,
          'Dropbox-API-Arg': headerJson(arg),
          ...(body ? { 'content-type': 'application/octet-stream' } : {}),
        },
        body: body ? new Uint8Array(body) : undefined,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      if (attempt === 0) continue;
      throw new StorageUnavailableError(`Dropbox could not be reached (${(err as Error).message})`);
    }
    if (attempt === 0 && res.status === 401) {
      token = null;
      continue;
    }
    if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
      const after = Number(res.headers.get('retry-after'));
      await wait(Math.min(Number.isFinite(after) && after > 0 ? after : 1, 5) * 1000);
      continue;
    }
    return res;
  }
}

/** /gsit-helpdesk/2026-12/fil_… : grouped by month, named by id (the name stays in the record) */
const pathOf = (f: StoredFile) => `${folder}/${f.createdAt.slice(0, 7)}/${f.id}`;

async function upload(f: StoredFile, data: Buffer) {
  const res = await contentCall('/2/files/upload', { path: pathOf(f), mode: 'overwrite', autorename: false, mute: true }, data);
  if (!res.ok) throw new StorageUnavailableError(`Dropbox upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

// ---------------------------------------------------------------------------
// Storing and reading
// ---------------------------------------------------------------------------

/** Files waiting for a copy in Dropbox (it was unreachable when they arrived) */
const pending = new Map<string, StoredFile>();

/**
 * Copies a new upload to Dropbox and drops its bytes from memory. On failure the file stays in memory, keeps
 * working and is retried later; the caller never sees an error.
 */
export async function persistFile(f: StoredFile): Promise<void> {
  if (fileStorage !== 'dropbox' || !f.data) return;
  const data = f.data;
  try {
    await upload(f, data);
    // Freed only if nothing replaced the bytes meanwhile
    if (f.data === data) f.data = null;
    pending.delete(f.id);
    // Dropbox is answering again: copy what was waiting now rather than at the next timer
    if (pending.size && !retrying) void retryPendingFiles();
  } catch (err) {
    pending.set(f.id, f);
    console.warn(`File ${f.id} kept in memory; Dropbox copy will be retried: ${(err as Error).message}`);
  }
}

/** Retries the copies that failed. Runs on a timer; one at a time so a slow Dropbox is not flooded. */
let retrying = false;
export async function retryPendingFiles(): Promise<void> {
  if (retrying) return;
  retrying = true;
  try {
    for (const f of [...pending.values()]) await persistFile(f);
  } finally {
    retrying = false;
  }
}

if (fileStorage === 'dropbox') setInterval(() => void retryPendingFiles(), RETRY_MS).unref();

/** The bytes to send: from memory, or a stream from Dropbox. null when Dropbox no longer has the file. */
export async function readFile(f: StoredFile): Promise<Buffer | Readable | null> {
  if (f.data) return f.data;
  if (fileStorage !== 'dropbox') return null;
  const res = await contentCall('/2/files/download', { path: pathOf(f) });
  if (res.status === 409) return null; // path/not_found
  if (!res.ok || !res.body) throw new StorageUnavailableError(`Dropbox download failed (${res.status})`);
  return Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
}

/** Checks the Dropbox credentials at start-up, so a wrong token shows in the log at once rather than on first upload */
export async function checkFileStorage(): Promise<void> {
  if (fileStorage !== 'dropbox') return;
  try {
    await accessToken();
    console.log(`File storage: ${fileStorageLabel()}, signed in`);
  } catch (err) {
    console.error(`File storage: ${fileStorageLabel()}, sign-in FAILED (files stay in memory until it works): ${(err as Error).message}`);
  }
}
