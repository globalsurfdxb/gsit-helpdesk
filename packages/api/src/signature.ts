/**
 * Email signatures as a small structured document (Outlook-style rich text without raw HTML):
 * lines of formatted text, links and inline images. Stored and sent as JSON, rendered by React,
 * so a signature can never carry script or arbitrary markup.
 */
import { z } from 'zod';

export const SIGNATURE_COLORS = ['#1f2937', '#64748b', '#1a2756', '#2563eb', '#0f766e', '#16a34a', '#d97706', '#dc2626'] as const;
export const SIGNATURE_SIZES = ['sm', 'md', 'lg'] as const;
export type SignatureSize = (typeof SIGNATURE_SIZES)[number];
export const SIGNATURE_ALIGNS = ['left', 'center', 'right'] as const;
export type SignatureAlign = (typeof SIGNATURE_ALIGNS)[number];

export const SIGNATURE_LIMITS = {
  maxLines: 40,
  maxRunsPerLine: 40,
  maxChars: 2000,
  maxImages: 3,
  maxImageBytes: 1024 * 1024,
  minImageWidth: 40,
  maxImageWidth: 480,
} as const;

/** Image widths offered in the editor, like Outlook's size presets */
export const SIGNATURE_IMAGE_WIDTHS = [
  { width: 80, label: 'Small' },
  { width: 140, label: 'Medium' },
  { width: 220, label: 'Large' },
  { width: 400, label: 'Banner' },
] as const;

export interface SignatureText {
  type: 'text';
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** One of SIGNATURE_COLORS (any #rrggbb is accepted) */
  color?: string;
  size?: SignatureSize;
  /** http(s), mailto: or tel: link */
  href?: string;
}

export interface SignatureImageNode {
  type: 'image';
  fileId: string;
  /** Set by the API when it returns the signature; ignored on input */
  url?: string;
  alt: string;
  width: number;
}

export type SignatureInline = SignatureText | SignatureImageNode;

export interface SignatureLine {
  align?: SignatureAlign;
  children: SignatureInline[];
}

export interface SignatureDoc {
  lines: SignatureLine[];
}

const SAFE_HREF = /^(https?:\/\/[^\s"<>]+|mailto:[^\s"<>]+|tel:[+\d\s().-]+)$/i;

const textSchema = z.object({
  type: z.literal('text'),
  text: z.string().max(SIGNATURE_LIMITS.maxChars),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, { error: 'Colours must be #rrggbb' })
    .optional(),
  size: z.enum(SIGNATURE_SIZES).optional(),
  href: z.string().max(500).regex(SAFE_HREF, { error: 'Links must start with https://, mailto: or tel:' }).optional(),
});

const imageSchema = z.object({
  type: z.literal('image'),
  fileId: z.string().min(1),
  alt: z.string().trim().max(120, { error: 'Keep image descriptions under 120 characters' }),
  width: z
    .number()
    .int()
    .min(SIGNATURE_LIMITS.minImageWidth)
    .max(SIGNATURE_LIMITS.maxImageWidth, { error: `Images can be at most ${SIGNATURE_LIMITS.maxImageWidth}px wide` }),
});

export const signatureDocSchema = z
  .object({
    lines: z
      .array(
        z.object({
          align: z.enum(SIGNATURE_ALIGNS).optional(),
          children: z.array(z.discriminatedUnion('type', [textSchema, imageSchema])).max(SIGNATURE_LIMITS.maxRunsPerLine),
        }),
      )
      .max(SIGNATURE_LIMITS.maxLines, { error: `Keep the signature under ${SIGNATURE_LIMITS.maxLines} lines` }),
  })
  .superRefine((doc, ctx) => {
    const nodes = doc.lines.flatMap((l) => l.children);
    const chars = nodes.reduce((n, c) => n + (c.type === 'text' ? c.text.length : 0), 0);
    if (chars > SIGNATURE_LIMITS.maxChars) ctx.addIssue({ code: 'custom', message: `Signature must be ${SIGNATURE_LIMITS.maxChars} characters or fewer` });
    if (nodes.filter((c) => c.type === 'image').length > SIGNATURE_LIMITS.maxImages)
      ctx.addIssue({ code: 'custom', message: `Add up to ${SIGNATURE_LIMITS.maxImages} images` });
  });
export type SignatureDocInput = z.infer<typeof signatureDocSchema>;

export const EMPTY_SIGNATURE: SignatureDoc = { lines: [] };

/** A signature with no text and no images */
export function isEmptySignature(doc: SignatureDoc | null | undefined): boolean {
  return !doc || doc.lines.every((l) => l.children.every((c) => c.type === 'text' && !c.text.trim()));
}

/** Plain-text lines become a signature, e.g. for new agents and seed data */
export function signatureFromText(text: string): SignatureDoc {
  return { lines: text.split('\n').map((line) => ({ children: line ? [{ type: 'text', text: line }] : [] })) };
}

/** Plain-text version, for previews, logs and channels without formatting (WhatsApp, chat) */
export function signatureToText(doc: SignatureDoc): string {
  return doc.lines
    .map((l) =>
      l.children
        .map((c) => (c.type === 'text' ? c.text : `[${c.alt || 'image'}]`))
        .join('')
        .trimEnd(),
    )
    .join('\n')
    .trim();
}

/** A stable string for comparing signatures: field order and image URLs don't matter. */
export function signatureKey(doc: SignatureDoc): string {
  return JSON.stringify(
    doc.lines.map((l) => [
      l.align && l.align !== 'left' ? l.align : '',
      l.children.map((c) =>
        c.type === 'image' ? ['img', c.fileId, c.alt, c.width] : ['t', c.text, !!c.bold, !!c.italic, !!c.underline, c.color ?? '', c.size ?? '', c.href ?? ''],
      ),
    ]),
  );
}

// ---------------------------------------------------------------------------
// Saved signatures: several per agent, picked per reply
// ---------------------------------------------------------------------------

export const MAX_SIGNATURES = 10;

export interface SavedSignature {
  id: string;
  /** Unique per agent, e.g. "Formal", "Short", "AMC clients" */
  name: string;
  doc: SignatureDoc;
  /** Used for new replies; exactly one when the agent has any */
  isDefault: boolean;
  updatedAt: string;
}

const signatureName = z.string().trim().min(1, { error: 'Name the signature' }).max(40, { error: 'Keep the name under 40 characters' });

export const createSignatureSchema = z.object({ name: signatureName, doc: signatureDocSchema, isDefault: z.boolean().optional() });
export type CreateSignatureInput = z.infer<typeof createSignatureSchema>;

export const updateSignatureSchema = z.object({ name: signatureName.optional(), doc: signatureDocSchema.optional(), isDefault: z.literal(true).optional() });
export type UpdateSignatureInput = z.infer<typeof updateSignatureSchema>;

/** Default first, then by name */
export function sortSignatures<T extends Pick<SavedSignature, 'name' | 'isDefault'>>(list: T[]): T[] {
  return [...list].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
}
