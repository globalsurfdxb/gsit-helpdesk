/** Uploaded files: message attachments and signature images. The bytes live in memory or Dropbox (file-store.ts). */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import {
  ATTACHMENT_LIMITS,
  attachmentProblem,
  formatBytes,
  INLINE_IMAGE_TYPES,
  SIGNATURE_LIMITS,
  type Attachment,
  type ID,
  type SignatureDoc,
  type SignatureDocInput,
  type SignatureInline,
} from '@helpdesk/api';
import type { Ctx } from './access';
import { fileSecret } from './config';
import { db, type FileRec } from './db';
import { invalid, notFound } from './errors';
import { persistFile } from './file-store';

const isInlineImage = (mime: string) => (INLINE_IMAGE_TYPES as readonly string[]).includes(mime);

/**
 * Path on the API origin; the name is only there so downloads and new tabs show it. Records keep this plain path;
 * every response and live event gets it signed (see signFileLinks).
 */
const fileUrl = (f: FileRec) => `/api/v1/files/${f.id}/${encodeURIComponent(f.name)}`;

// ---------------------------------------------------------------------------
// Signed links. Images load in <img> tags, which can't send the sign-in header, so the signature travels in the
// link and a copied or leaked link stops working. Expiry is rounded to a 6-hour step, which keeps a link stable
// (and cacheable) for hours: a link is valid for 12 to 18 hours.
// ---------------------------------------------------------------------------

const STEP_MS = 6 * 60 * 60_000;
const sign = (id: ID, exp: number) => createHmac('sha256', fileSecret).update(`${id}.${exp}`).digest('base64url');

function signedQuery(id: ID, now = Date.now()) {
  const exp = Math.ceil((now + 12 * 60 * 60_000) / STEP_MS) * STEP_MS;
  return `exp=${exp}&sig=${sign(id, exp)}`;
}

export function fileLinkValid(id: ID, exp: unknown, sig: unknown, now = Date.now()): boolean {
  if (typeof exp !== 'string' || typeof sig !== 'string' || !/^\d+$/.test(exp)) return false;
  const expires = Number(exp);
  if (expires < now) return false;
  const expected = Buffer.from(sign(id, expires));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const FILE_PATH = /"\/api\/v1\/files\/(fil_[\w-]+)\/([^"?]*)"/g;

/** Adds a fresh signature to every file link in a response or event payload. */
export function signFileLinks<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  const json = JSON.stringify(value);
  if (!json.includes('/api/v1/files/')) return value;
  return JSON.parse(json.replace(FILE_PATH, (_m, id: string, name: string) => `"/api/v1/files/${id}/${name}?${signedQuery(id)}"`)) as T;
}

export function toAttachment(f: FileRec): Attachment {
  return { id: f.id, name: f.name, mimeType: f.mimeType, size: f.size, url: fileUrl(f), isImage: isInlineImage(f.mimeType) };
}

/** Strips folders and control characters so the name is safe in headers and on disk. */
function cleanName(raw: string) {
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    // keep the raw value
  }
  name = (name.split(/[\\/]/).pop() ?? '')
    .replace(/[\u0000-\u001f\u007f"]/g, '')
    .trim()
    .slice(0, 200);
  return name || 'file';
}

/** The signature with image URLs filled in; images whose file is gone are dropped. */
export function resolveSignature(doc: SignatureDocInput): SignatureDoc {
  return {
    lines: doc.lines.map((line) => ({
      ...line,
      children: line.children.flatMap((c): SignatureInline[] => {
        if (c.type === 'text') return [c];
        const f = db.files.find((x) => x.id === c.fileId);
        return f ? [{ ...c, url: fileUrl(f) }] : [];
      }),
    })),
  };
}

/** Signature images must be the agent's own small PNG, JPEG, GIF or WebP files. URLs are dropped. */
export function checkSignature(ctx: Ctx, doc: SignatureDocInput): SignatureDocInput {
  for (const node of doc.lines.flatMap((l) => l.children)) {
    if (node.type !== 'image') continue;
    const f = db.files.find((x) => x.id === node.fileId && x.ownerId === ctx.agent.id);
    if (!f) throw invalid('A signature image is missing. Upload it again.', { signature: 'Image not found' });
    if (!isInlineImage(f.mimeType)) throw invalid(`${f.name} is not a PNG, JPEG, GIF or WebP image`, { signature: 'Unsupported image type' });
    if (f.size > SIGNATURE_LIMITS.maxImageBytes)
      throw invalid(`${f.name} is larger than ${formatBytes(SIGNATURE_LIMITS.maxImageBytes)}`, { signature: 'Image too large' });
  }
  return {
    lines: doc.lines.map((line) => ({
      ...(line.align && line.align !== 'left' ? { align: line.align } : {}),
      children: line.children.map((c) => (c.type === 'image' ? { type: 'image' as const, fileId: c.fileId, alt: c.alt, width: c.width } : c)),
    })),
  };
}

/** Owner of files GS Chat copies onto tickets (never an agent, so agents can't attach them) */
export const GSCHAT_FILE_OWNER = 'integration:gschat';

/** Checks and stores an uploaded file: the same rules for agents and for GS Chat. */
async function storeFile(rawName: string, rawType: string, data: Buffer, ownerId: ID, extra: Pick<FileRec, 'sourceKey'> = {}): Promise<FileRec> {
  const name = cleanName(rawName);
  const problem = attachmentProblem(name, data.length);
  if (problem) throw invalid(problem);
  const mimeType = /^[\w.+-]+\/[\w.+-]+$/.test(rawType) ? rawType.toLowerCase() : 'application/octet-stream';
  const file: FileRec = { id: `fil_${randomUUID()}`, name, mimeType, size: data.length, data, ownerId, createdAt: new Date().toISOString(), ...extra };
  db.files.push(file);
  await persistFile(file);
  return file;
}

export async function saveUpload(ctx: Ctx, rawName: string, rawType: string, data: Buffer): Promise<Attachment> {
  return toAttachment(await storeFile(rawName, rawType, data, ctx.agent.id));
}

/** A file from a GS Chat transcript. A retry with the same source key returns the file already stored. */
export async function saveChatFile(rawName: string, rawType: string, data: Buffer, sourceKey: string): Promise<FileRec> {
  const existing = db.files.find((f) => f.ownerId === GSCHAT_FILE_OWNER && f.sourceKey === sourceKey);
  if (existing) return existing;
  return storeFile(rawName, rawType, data, GSCHAT_FILE_OWNER, { sourceKey });
}

/** Seed only: a GS Chat file already attached to a ticket */
export function seedChatFile(name: string, mimeType: string, data: Buffer, ticketId: ID): Attachment {
  const file: FileRec = {
    id: `fil_${randomUUID()}`,
    name,
    mimeType,
    size: data.length,
    data,
    ownerId: GSCHAT_FILE_OWNER,
    ticketId,
    createdAt: new Date().toISOString(),
  };
  db.files.push(file);
  return toAttachment(file);
}

/** Files the agent uploaded, checked against the per-message limits. */
export function attachmentsFor(ctx: Ctx, ids: ID[] = []): Attachment[] {
  const unique = [...new Set(ids)];
  if (unique.length > ATTACHMENT_LIMITS.maxFiles) throw invalid(`Attach up to ${ATTACHMENT_LIMITS.maxFiles} files`);
  const files = unique.map((id) => {
    const f = db.files.find((x) => x.id === id && x.ownerId === ctx.agent.id);
    if (!f) throw invalid('An attachment is missing. Remove it and attach it again.', { attachmentIds: 'Attachment not found' });
    return f;
  });
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > ATTACHMENT_LIMITS.maxTotalBytes)
    throw invalid(`Attachments add up to ${formatBytes(total)}; the limit is ${formatBytes(ATTACHMENT_LIMITS.maxTotalBytes)}`);
  return files.map(toAttachment);
}

/**
 * The file and the headers to serve it with. Images and PDFs open in the browser; anything else
 * downloads. nosniff and a sandbox policy stop an uploaded file from running as a page.
 */
export function fileForDownload(id: ID) {
  const f = db.files.find((x) => x.id === id);
  if (!f) throw notFound('File');
  const inline = isInlineImage(f.mimeType) || f.mimeType === 'application/pdf';
  const headers: Record<string, string> = {
    'Content-Type': inline ? f.mimeType : 'application/octet-stream',
    'Content-Length': String(f.size),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    // A signed link lasts at most 18 hours
    'Cache-Control': 'private, max-age=3600',
    // Let the web app (another port) show images, but not other sites
    'Cross-Origin-Resource-Policy': 'same-site',
  };
  if (!inline) headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
  return { file: f, headers };
}

// ---------------------------------------------------------------------------
// Seed files, generated so the repository ships no binaries
// ---------------------------------------------------------------------------

export function seedFile(name: string, mimeType: string, data: Buffer, ownerId: ID): Attachment {
  const file: FileRec = { id: `fil_${randomUUID()}`, name, mimeType, size: data.length, data, ownerId, createdAt: new Date().toISOString() };
  db.files.push(file);
  return toAttachment(file);
}

/** A photo-like PNG of a router with its status lights, as a client would send it. */
export function routerPhotoPng(): Buffer {
  const w = 480;
  const h = 270;
  const px = Buffer.alloc(w * h * 3);
  const set = (x: number, y: number, [r, g, b]: number[]) => {
    const i = (y * w + x) * 3;
    px[i] = r!;
    px[i + 1] = g!;
    px[i + 2] = b!;
  };
  const rect = (x0: number, y0: number, x1: number, y1: number, c: number[]) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, c);
  };
  const disc = (cx: number, cy: number, r: number, c: number[]) => {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(x, y, c);
  };
  // Wall with a soft vertical gradient, then a shelf
  for (let y = 0; y < h; y++) rect(0, y, w, y + 1, [226 - y / 8, 230 - y / 8, 236 - y / 10]);
  rect(0, 200, w, 214, [150, 120, 90]);
  rect(0, 214, w, h, [120, 96, 72]);
  // Router body and antennas
  rect(110, 120, 370, 200, [38, 42, 52]);
  rect(110, 120, 370, 126, [62, 68, 82]);
  rect(140, 40, 148, 120, [30, 33, 40]);
  rect(332, 40, 340, 120, [30, 33, 40]);
  // Status lights: power, WAN, LAN, Wi-Fi (all look normal, as the client says)
  const lights = [
    [46, 204, 113],
    [46, 204, 113],
    [46, 204, 113],
    [241, 196, 15],
  ];
  lights.forEach((c, i) => {
    disc(
      175 + i * 42,
      160,
      8,
      c.map((v) => Math.round(v * 0.45)),
    );
    disc(175 + i * 42, 160, 5, c);
  });
  // Ports on the side
  for (let i = 0; i < 4; i++) rect(300 + i * 16, 182, 312 + i * 16, 192, [12, 14, 18]);
  return encodePng(w, h, px);
}

function encodePng(w: number, h: number, rgb: Buffer): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** A one-page PDF quotation. */
export function quotePdf(lines: string[]): Buffer {
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 18 : 11} Tf 56 ${780 - i * 22} Td (${l.replace(/[()\\]/g, '\\$&')}) Tj ET`).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** The GS mark (blocky "GS" and the four brand squares) for seeded signatures. */
export function gsLogoPng(): Buffer {
  const w = 132;
  const h = 56;
  const px = Buffer.alloc(w * h * 3, 255);
  const rect = (x0: number, y0: number, rw: number, rh: number, [r, g, b]: number[]) => {
    for (let y = y0; y < y0 + rh; y++)
      for (let x = x0; x < x0 + rw; x++) {
        const i = (y * w + x) * 3;
        px[i] = r!;
        px[i + 1] = g!;
        px[i + 2] = b!;
      }
  };
  const glyphs = {
    G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  };
  const navy = [26, 39, 86];
  const draw = (rows: string[], ox: number) => rows.forEach((row, y) => [...row].forEach((c, x) => c === '#' && rect(ox + x * 6, 7 + y * 6, 6, 6, navy)));
  draw(glyphs.G, 6);
  draw(glyphs.S, 42);
  const squares = [
    [46, 125, 246],
    [229, 72, 77],
    [48, 164, 108],
    [18, 165, 184],
  ];
  squares.forEach((c, i) => rect(84 + (i % 2) * 20, 13 + Math.floor(i / 2) * 20, 16, 16, c));
  return encodePng(w, h, px);
}
