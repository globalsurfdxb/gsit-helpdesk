'use client';

import {
  formatBytes,
  INLINE_IMAGE_TYPES,
  SIGNATURE_COLORS,
  SIGNATURE_IMAGE_WIDTHS,
  SIGNATURE_LIMITS,
  type SignatureAlign,
  type SignatureDoc,
  type SignatureInline,
  type SignatureLine,
  type SignatureSize,
  type SignatureText,
  signatureKey,
} from '@helpdesk/api';
import { cn, Spinner, useDismiss } from '@helpdesk/ui';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ImagePlus,
  Italic,
  Link2,
  RemoveFormatting,
  Trash2,
  Underline,
  Unlink,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api, fileUrl } from '@/lib/api';
import { errorMessage } from '@/lib/errors';

// ---------------------------------------------------------------------------
// Document <-> editor HTML. The editor's HTML is only ever built here, from data, with escaping;
// what agents type or paste is read back into the document model, so no markup is stored.
// ---------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** execCommand('fontSize') levels used for Small / Normal / Large */
const SIZE_LEVEL: Record<SignatureSize, string> = { sm: '2', md: '3', lg: '5' };

function inlineToHtml(node: SignatureInline): string {
  if (node.type === 'image') {
    const url = node.url ?? '';
    return `<img src="${esc(url ? fileUrl(url) : '')}" data-file-id="${esc(node.fileId)}" data-url="${esc(url)}" alt="${esc(node.alt)}" width="${node.width}">`;
  }
  let html = esc(node.text);
  if (node.color || (node.size && node.size !== 'md'))
    html = `<font${node.color ? ` color="${esc(node.color)}"` : ''}${node.size && node.size !== 'md' ? ` size="${SIZE_LEVEL[node.size]}"` : ''}>${html}</font>`;
  if (node.underline) html = `<u>${html}</u>`;
  if (node.italic) html = `<i>${html}</i>`;
  if (node.bold) html = `<b>${html}</b>`;
  if (node.href) html = `<a href="${esc(node.href)}">${html}</a>`;
  return html;
}

function docToHtml(doc: SignatureDoc): string {
  return doc.lines
    .map((line) => {
      const style = line.align && line.align !== 'left' ? ` style="text-align: ${line.align}"` : '';
      return `<div${style}>${line.children.map(inlineToHtml).join('') || '<br>'}</div>`;
    })
    .join('');
}

type Marks = Omit<SignatureText, 'type' | 'text'>;

const toHex = (color: string): string | undefined => {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : undefined;
};

const sizeFromLevel = (level: string | null): SignatureSize | undefined => {
  const n = Number(level);
  if (!n) return undefined;
  return n <= 2 ? 'sm' : n >= 4 ? 'lg' : undefined;
};

const sizeFromPx = (px: string): SignatureSize | undefined => {
  const n = parseFloat(px);
  if (!n) return undefined;
  return n < 13 ? 'sm' : n > 15 ? 'lg' : undefined;
};

function marksOf(el: HTMLElement, base: Marks): Marks {
  const m: Marks = { ...base };
  const tag = el.tagName;
  if (tag === 'B' || tag === 'STRONG') m.bold = true;
  if (tag === 'I' || tag === 'EM') m.italic = true;
  if (tag === 'U') m.underline = true;
  if (tag === 'A') {
    const href = el.getAttribute('href') ?? '';
    if (/^(https?:|mailto:|tel:)/i.test(href)) m.href = href;
  }
  if (tag === 'FONT') {
    const color = el.getAttribute('color');
    if (color) m.color = toHex(color) ?? m.color;
    const size = el.getAttribute('size');
    if (size) m.size = sizeFromLevel(size);
  }
  const s = el.style;
  if (s.fontWeight === 'bold' || Number(s.fontWeight) >= 600) m.bold = true;
  if (s.fontStyle === 'italic') m.italic = true;
  if (s.textDecorationLine.includes('underline') || s.textDecoration.includes('underline')) m.underline = true;
  if (s.color) m.color = toHex(s.color) ?? m.color;
  if (s.fontSize) m.size = sizeFromPx(s.fontSize);
  return m;
}

const sameMarks = (a: SignatureText, b: Marks) =>
  !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline && a.color === b.color && a.size === b.size && a.href === b.href;

const clean = (m: Marks): Marks => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && v !== false)) as Marks;

/** Reads the editor's DOM back into a signature, keeping only what the model allows. */
function htmlToDoc(root: HTMLElement): SignatureDoc {
  const lines: SignatureLine[] = [];
  let current: SignatureLine | null = null;
  const line = (align?: SignatureAlign) => {
    if (!current) {
      current = { ...(align && align !== 'left' ? { align } : {}), children: [] };
      lines.push(current);
    }
    return current;
  };
  const alignOf = (el: HTMLElement, fallback?: SignatureAlign): SignatureAlign | undefined => {
    const a = el.style.textAlign || el.getAttribute('align') || '';
    return a === 'center' || a === 'right' || a === 'left' ? a : fallback;
  };

  const walk = (node: Node, marks: Marks, align?: SignatureAlign) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.nodeValue ?? '').replace(/ /g, ' ').replace(/\n/g, '');
        if (!text) continue;
        const target = line(align);
        const last = target.children.at(-1);
        if (last?.type === 'text' && sameMarks(last, marks)) last.text += text;
        else target.children.push({ type: 'text', text, ...clean(marks) });
        continue;
      }
      if (!(child instanceof HTMLElement)) continue;
      const tag = child.tagName;
      if (tag === 'BR') {
        if (current) current = null;
        else lines.push({ ...(align && align !== 'left' ? { align } : {}), children: [] });
      } else if (tag === 'IMG') {
        const fileId = child.dataset.fileId;
        if (!fileId) continue;
        const width = Number(child.getAttribute('width')) || 140;
        line(align).children.push({
          type: 'image',
          fileId,
          url: child.dataset.url,
          alt: child.getAttribute('alt') ?? '',
          width: Math.min(SIGNATURE_LIMITS.maxImageWidth, Math.max(SIGNATURE_LIMITS.minImageWidth, Math.round(width))),
        });
      } else if (tag === 'DIV' || tag === 'P' || tag === 'LI' || /^H[1-6]$/.test(tag)) {
        current = null;
        walk(child, marksOf(child, marks), alignOf(child, align));
        current = null;
      } else if (tag !== 'SCRIPT' && tag !== 'STYLE') {
        walk(child, marksOf(child, marks), align);
      }
    }
  };
  walk(root, {});
  while (lines.length && lines.at(-1)!.children.length === 0) lines.pop();
  return { lines };
}

// ---------------------------------------------------------------------------
// Toolbar pieces
// ---------------------------------------------------------------------------

/** Toolbar buttons keep the editor's selection: they act on mouse down without taking focus. */
function ToolButton({
  label,
  icon: Icon,
  active,
  disabled,
  onRun,
  children,
}: {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onRun: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onRun}
      className={cn(
        'inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-1.5 text-ink-2 transition hover:bg-primary-50 hover:text-primary disabled:pointer-events-none disabled:opacity-40',
        active && 'bg-primary-50 text-primary',
      )}
    >
      <Icon aria-hidden className="size-4" />
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px bg-line" />;

/** Small popover under a toolbar button; closes on outside click or Escape */
function ToolPopover({
  label,
  trigger,
  children,
  open,
  onOpenChange,
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, [ref], () => onOpenChange(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onOpenChange(!open)}
        className={cn(
          'inline-flex h-8 items-center gap-1 rounded-md px-1.5 text-ink-2 transition hover:bg-primary-50 hover:text-primary',
          open && 'bg-primary-50 text-primary',
        )}
      >
        {trigger}
        <ChevronDown aria-hidden className="size-3 text-faint" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute top-full left-0 z-40 mt-1.5 animate-pop-in rounded-lg border border-line bg-surface p-2 shadow-pop"
        >
          {children}
        </div>
      )}
    </div>
  );
}

const SIZE_LABEL: Record<SignatureSize, string> = { sm: 'Small', md: 'Normal', lg: 'Large' };

/** Turns what an agent types into a safe link: emails → mailto:, phone numbers → tel:, else https:// */
function normaliseLink(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(v)) return /^(https?:\/\/[^\s"<>]+|mailto:[^\s"<>]+|tel:[+\d\s().-]+)$/i.test(v) ? v : null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `mailto:${v}`;
  if (/^\+?[\d\s().-]{6,}$/.test(v)) return `tel:${v.replace(/\s/g, '')}`;
  if (/^[\w-]+(\.[\w-]+)+([/?#][^\s"<>]*)?$/.test(v)) return `https://${v}`;
  return null;
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

interface ToolState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  size: SignatureSize;
  link: boolean;
}

/**
 * Outlook-style signature editor: formatted text, colours, links and images in one place,
 * edited directly where they appear. Keyboard shortcuts (Ctrl/Cmd + B, I, U, Z) work as usual.
 */
export function SignatureEditor({
  value,
  onChange,
  labelId,
  describedBy,
  invalid,
}: {
  value: SignatureDoc;
  onChange: (doc: SignatureDoc) => void;
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastRange = useRef<Range | null>(null);
  const emitted = useRef<string>('');
  const hintId = useId();
  const editorId = `${hintId}-editor`;
  const [tools, setTools] = useState<ToolState>({ bold: false, italic: false, underline: false, size: 'md', link: false });
  const [menu, setMenu] = useState<'size' | 'color' | 'link' | null>(null);
  const [linkText, setLinkText] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  // The clicked image, as data; its element is looked up by position when it changes
  const [selected, setSelected] = useState<{ index: number; fileId: string; width: number; alt: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);

  // Load the document into the editor when it changes from outside (first render, Discard, save)
  useEffect(() => {
    const el = editorRef.current;
    const json = signatureKey(value);
    if (!el || json === emitted.current) return;
    el.innerHTML = docToHtml(value);
    emitted.current = json;
    setEmpty(value.lines.length === 0);
    setSelected(null);
  }, [value]);

  const emit = () => {
    const el = editorRef.current;
    if (!el) return;
    const doc = htmlToDoc(el);
    emitted.current = signatureKey(doc);
    setEmpty(doc.lines.length === 0);
    onChange(doc);
  };

  // Remember the caret so toolbar actions (which may take focus) apply where the agent was typing
  useEffect(() => {
    const onSelection = () => {
      const el = editorRef.current;
      const sel = document.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
      lastRange.current = sel.getRangeAt(0).cloneRange();
      const anchor = sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
      setTools({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        // Read the rendered size: the browser's own levels treat our 13.5px body text as "small"
        size: (anchor && sizeFromPx(getComputedStyle(anchor).fontSize)) ?? 'md',
        link: !!anchor?.closest('a'),
      });
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const restore = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = document.getSelection();
    if (sel && lastRange.current && el.contains(lastRange.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(lastRange.current);
    }
  };

  /** Runs a formatting command on the saved selection, then reads the result back. */
  const run = (command: string, arg?: string) => {
    restore();
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(command, false, arg);
    emit();
  };

  const imageCount = () => editorRef.current?.querySelectorAll('img[data-file-id]').length ?? 0;

  const insertImage = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    if (imageCount() >= SIGNATURE_LIMITS.maxImages) return setProblem(`A signature can have up to ${SIGNATURE_LIMITS.maxImages} images`);
    if (!(INLINE_IMAGE_TYPES as readonly string[]).includes(file.type)) return setProblem(`${file.name} is not a PNG, JPEG, GIF or WebP image`);
    if (file.size > SIGNATURE_LIMITS.maxImageBytes)
      return setProblem(`${file.name} is ${formatBytes(file.size)}; images can be up to ${formatBytes(SIGNATURE_LIMITS.maxImageBytes)}`);
    setUploading(true);
    try {
      const saved = await api.files.upload(file, file.name);
      const alt = saved.name
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      const node: SignatureInline = { type: 'image', fileId: saved.id, url: saved.url, alt: alt.charAt(0).toUpperCase() + alt.slice(1), width: 140 };
      restore();
      document.execCommand('insertHTML', false, inlineToHtml(node));
      emit();
    } catch (err) {
      setProblem(errorMessage(err, 'The image could not be uploaded'));
    } finally {
      setUploading(false);
    }
  };

  const applyLink = () => {
    const href = normaliseLink(linkText);
    if (!href) {
      setLinkError('Enter a web address, email address or phone number');
      return;
    }
    restore();
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed) {
      const label = href.replace(/^(mailto:|tel:|https?:\/\/)/i, '');
      document.execCommand('insertHTML', false, `<a href="${esc(href)}">${esc(label)}</a>`);
    } else {
      document.execCommand('createLink', false, href);
    }
    emit();
    setMenu(null);
  };

  const images = () => Array.from(editorRef.current?.querySelectorAll<HTMLImageElement>('img[data-file-id]') ?? []);
  const selectedEl = () => (selected ? (images()[selected.index] ?? null) : null);

  const selectImage = (img: HTMLImageElement | null) => {
    if (!img?.dataset.fileId) return setSelected(null);
    setSelected({
      index: images().indexOf(img),
      fileId: img.dataset.fileId,
      width: Number(img.getAttribute('width')) || 140,
      alt: img.getAttribute('alt') ?? '',
    });
  };

  const updateImage = (change: { width?: number; alt?: string }) => {
    const img = selectedEl();
    if (!img || !selected) return;
    if (change.width) img.setAttribute('width', String(change.width));
    if (change.alt !== undefined) img.setAttribute('alt', change.alt);
    setSelected({ ...selected, ...change });
    emit();
  };

  const removeImage = () => {
    selectedEl()?.remove();
    setSelected(null);
    emit();
  };

  // Frame the selected image
  useEffect(() => {
    const all = Array.from(editorRef.current?.querySelectorAll<HTMLImageElement>('img[data-file-id]') ?? []);
    all.forEach((img, i) => img.toggleAttribute('data-selected', selected?.index === i));
  }, [selected]);

  return (
    <div
      className={cn('rounded-lg border bg-surface transition focus-within:border-primary focus-within:shadow-ring', invalid ? 'border-danger' : 'border-field')}
    >
      {/* Toolbar */}
      <div
        role="toolbar"
        aria-label="Signature formatting"
        aria-controls={editorId}
        className="flex flex-wrap items-center gap-0.5 border-b border-line-soft px-1.5 py-1"
      >
        <ToolButton label="Bold (Ctrl+B)" icon={Bold} active={tools.bold} onRun={() => run('bold')} />
        <ToolButton label="Italic (Ctrl+I)" icon={Italic} active={tools.italic} onRun={() => run('italic')} />
        <ToolButton label="Underline (Ctrl+U)" icon={Underline} active={tools.underline} onRun={() => run('underline')} />
        <Divider />
        <ToolPopover
          label="Text size"
          open={menu === 'size'}
          onOpenChange={(o) => setMenu(o ? 'size' : null)}
          trigger={<span className="w-12 text-left text-[12.5px] font-semibold">{SIZE_LABEL[tools.size]}</span>}
        >
          <div className="flex w-36 flex-col">
            {(['sm', 'md', 'lg'] as const).map((size) => (
              <button
                key={size}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  run('fontSize', SIZE_LEVEL[size]);
                  setMenu(null);
                }}
                className={cn('rounded-md px-2.5 py-1.5 text-left hover:bg-primary-50', tools.size === size && 'font-semibold text-primary')}
                style={{ fontSize: size === 'sm' ? 12 : size === 'lg' ? 16 : 13.5 }}
              >
                {SIZE_LABEL[size]}
              </button>
            ))}
          </div>
        </ToolPopover>
        <ToolPopover
          label="Text colour"
          open={menu === 'color'}
          onOpenChange={(o) => setMenu(o ? 'color' : null)}
          trigger={
            <span className="flex flex-col items-center leading-none">
              <span className="text-[13px] font-bold">A</span>
              <span aria-hidden className="mt-0.5 h-1 w-4 rounded-sm bg-linear-to-r from-[#1a2756] via-[#2563eb] to-[#dc2626]" />
            </span>
          }
        >
          <div className="grid w-[152px] grid-cols-4 gap-1.5">
            {SIGNATURE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                title={c}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  run('foreColor', c);
                  setMenu(null);
                }}
                className="size-8 rounded-md border border-line-soft ring-primary transition hover:scale-105 focus-visible:ring-2"
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </ToolPopover>
        <Divider />
        <ToolPopover
          label={tools.link ? 'Edit link' : 'Insert link'}
          open={menu === 'link'}
          onOpenChange={(o) => {
            setMenu(o ? 'link' : null);
            setLinkError(null);
            if (o) {
              const a = lastRange.current?.startContainer.parentElement?.closest('a');
              setLinkText(a?.getAttribute('href')?.replace(/^(mailto:|tel:)/i, '') ?? '');
            }
          }}
          trigger={<Link2 aria-hidden className="size-4" />}
        >
          <form
            className="w-72 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              applyLink();
            }}
          >
            <label className="block text-[12px] font-semibold text-ink-2" htmlFor={`${hintId}-link`}>
              Web address, email or phone
            </label>
            <input
              id={`${hintId}-link`}
              autoFocus
              value={linkText}
              onChange={(e) => {
                setLinkText(e.target.value);
                setLinkError(null);
              }}
              placeholder="gsit.example or helpdesk@example.com"
              aria-invalid={!!linkError || undefined}
              className="h-9 w-full rounded-md border border-field px-2.5 text-[13px] focus:border-primary focus:shadow-ring focus:outline-none aria-invalid:border-danger"
            />
            {linkError && <p className="text-[12px] text-danger">{linkError}</p>}
            <div className="flex justify-end gap-1.5">
              {tools.link && (
                <button
                  type="button"
                  onClick={() => {
                    run('unlink');
                    setMenu(null);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[12.5px] font-semibold text-muted hover:bg-subtle hover:text-ink"
                >
                  <Unlink aria-hidden className="size-3.5" /> Remove link
                </button>
              )}
              <button type="submit" className="h-8 rounded-md bg-primary px-3 text-[12.5px] font-semibold text-white hover:bg-primary-600">
                {tools.link ? 'Update' : 'Insert'}
              </button>
            </div>
          </form>
        </ToolPopover>
        <ToolButton label="Insert image" icon={ImagePlus} disabled={uploading} onRun={() => fileRef.current?.click()}>
          {uploading && <Spinner size={12} />}
        </ToolButton>
        <input
          ref={fileRef}
          type="file"
          accept={INLINE_IMAGE_TYPES.join(',')}
          hidden
          tabIndex={-1}
          onChange={(e) => {
            void insertImage(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Divider />
        <ToolButton label="Align left" icon={AlignLeft} onRun={() => run('justifyLeft')} />
        <ToolButton label="Align centre" icon={AlignCenter} onRun={() => run('justifyCenter')} />
        <ToolButton label="Align right" icon={AlignRight} onRun={() => run('justifyRight')} />
        <Divider />
        <ToolButton
          label="Clear formatting"
          icon={RemoveFormatting}
          onRun={() => {
            run('removeFormat');
            run('unlink');
          }}
        />
      </div>

      {/* Selected image: size, description and remove, like Outlook's picture options */}
      {selected && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft bg-primary-50/60 px-3 py-2 text-[12.5px]">
          <span className="font-semibold text-ink-2">Image</span>
          <div role="group" aria-label="Image size" className="flex rounded-md border border-line bg-surface p-0.5">
            {SIGNATURE_IMAGE_WIDTHS.map((w) => (
              <button
                key={w.width}
                type="button"
                aria-pressed={selected.width === w.width}
                onClick={() => updateImage({ width: w.width })}
                className={cn(
                  'rounded px-2 py-1 font-semibold text-muted hover:text-ink',
                  selected.width === w.width && 'bg-primary text-white hover:text-white',
                )}
              >
                {w.label}
              </button>
            ))}
          </div>
          <label className="flex min-w-[200px] flex-1 items-center gap-2">
            <span className="shrink-0 text-muted">Description</span>
            <input
              key={`${selected.index}-${selected.fileId}`}
              defaultValue={selected.alt}
              maxLength={120}
              onChange={(e) => updateImage({ alt: e.target.value })}
              placeholder="e.g. GS IT logo"
              className="h-8 w-full rounded-md border border-field bg-surface px-2 text-[12.5px] focus:border-primary focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={removeImage}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 font-semibold text-danger hover:bg-danger-50"
          >
            <Trash2 aria-hidden className="size-3.5" /> Remove
          </button>
        </div>
      )}

      {/* The signature itself, edited in place */}
      <div className="relative">
        {empty && (
          <p aria-hidden className="pointer-events-none absolute top-3 left-4 text-[13.5px] text-faint">
            Write your sign-off, name, title and contact details. Add a logo with the image button.
          </p>
        )}
        <div
          ref={editorRef}
          id={editorId}
          role="textbox"
          aria-multiline="true"
          aria-labelledby={labelId}
          aria-describedby={cn(describedBy, hintId) || undefined}
          aria-invalid={invalid || undefined}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          onInput={() => {
            setSelected(null);
            emit();
          }}
          onClick={(e) => selectImage(e.target instanceof HTMLImageElement ? e.target : null)}
          onKeyDown={(e) => {
            if (selected && (e.key === 'Backspace' || e.key === 'Delete')) {
              e.preventDefault();
              removeImage();
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            const image = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
            if (image) void insertImage(image);
            else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
          }}
          onDrop={(e) => {
            const image = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
            if (!image) return;
            e.preventDefault();
            void insertImage(image);
          }}
          className={cn(
            'min-h-[180px] px-4 py-3 text-[13.5px] leading-relaxed text-ink outline-none',
            '[&_a]:text-primary [&_a]:underline signature-editor',
            '[&_img]:inline-block [&_img]:h-auto [&_img]:max-w-full [&_img]:cursor-pointer [&_img]:align-middle',
            '[&_img[data-selected]]:outline-2 [&_img[data-selected]]:outline-offset-2 [&_img[data-selected]]:outline-primary',
          )}
        />
      </div>
      <p id={hintId} className="flex flex-wrap justify-between gap-x-3 border-t border-line-soft px-4 py-2 text-[11.5px] text-muted">
        <span>Click an image to resize, describe or remove it. Pasted text keeps your formatting, not the source&apos;s.</span>
        <span>
          Images: PNG, JPEG, GIF or WebP up to {formatBytes(SIGNATURE_LIMITS.maxImageBytes)}, at most {SIGNATURE_LIMITS.maxImages}
        </span>
      </p>
      {problem && (
        <p role="alert" className="border-t border-line-soft px-4 py-2 text-[12.5px] font-medium text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
