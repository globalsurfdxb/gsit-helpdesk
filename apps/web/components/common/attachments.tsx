'use client';

import { ATTACHMENT_LIMITS, attachmentProblem, formatBytes, type Attachment } from '@helpdesk/api';
import { cn, Spinner } from '@helpdesk/ui';
import { AlertCircle, Download, File, FileArchive, FileImage, FileSpreadsheet, FileText, Presentation, X, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fileUrl } from '@/lib/api';
import { errorMessage } from '@/lib/errors';

// ---------------------------------------------------------------------------
// Uploading
// ---------------------------------------------------------------------------

export interface Upload {
  key: string;
  name: string;
  size: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  file?: Attachment;
}

let seq = 0;

/**
 * Files picked for one message. Each file uploads as soon as it is added, so sending only
 * passes ids. Problems the API would refuse (type, size, count, total) are caught first.
 */
export function useUploads() {
  const [items, setItems] = useState<Upload[]>([]);
  // Read by add(), which can run twice before React re-renders (e.g. drop then paste)
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const patch = (key: string, next: Partial<Upload>) => setItems((list) => list.map((u) => (u.key === key ? { ...u, ...next } : u)));

  /** Adds files; returns messages for the ones that were refused. */
  const add = useCallback((files: File[]): string[] => {
    const problems: string[] = [];
    const current = itemsRef.current.filter((u) => u.status !== 'error');
    let total = current.reduce((sum, u) => sum + u.size, 0);
    let count = current.length;
    const accepted: Upload[] = [];
    for (const f of files) {
      const problem = attachmentProblem(f.name, f.size);
      if (problem) {
        problems.push(problem);
        continue;
      }
      if (count + 1 > ATTACHMENT_LIMITS.maxFiles) {
        problems.push(`You can attach up to ${ATTACHMENT_LIMITS.maxFiles} files to one message`);
        break;
      }
      if (total + f.size > ATTACHMENT_LIMITS.maxTotalBytes) {
        problems.push(`${f.name} would take the message over ${formatBytes(ATTACHMENT_LIMITS.maxTotalBytes)}`);
        continue;
      }
      count += 1;
      total += f.size;
      const item: Upload = { key: `up_${++seq}`, name: f.name, size: f.size, status: 'uploading' };
      accepted.push(item);
      api.files
        .upload(f, f.name)
        .then((file) => patch(item.key, { status: 'done', file }))
        .catch((err: unknown) => patch(item.key, { status: 'error', error: errorMessage(err, 'Upload failed') }));
    }
    if (accepted.length) setItems((list) => [...list, ...accepted]);
    return problems;
  }, []);

  const remove = useCallback((key: string) => setItems((list) => list.filter((u) => u.key !== key)), []);
  const reset = useCallback(() => setItems([]), []);

  return {
    items,
    add,
    remove,
    reset,
    uploading: items.some((u) => u.status === 'uploading'),
    failed: items.some((u) => u.status === 'error'),
    ids: items.flatMap((u) => (u.status === 'done' && u.file ? [u.file.id] : [])),
  };
}

/** Files in a drag or paste event; empty when it carries only text. */
export function filesFrom(data: DataTransfer | null): File[] {
  return data ? Array.from(data.files) : [];
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

function iconFor(name: string, mime: string): LucideIcon {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (mime.startsWith('image/')) return FileImage;
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return FileSpreadsheet;
  if (['ppt', 'pptx', 'key'].includes(ext)) return Presentation;
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext)) return FileArchive;
  if (['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'md', 'log'].includes(ext)) return FileText;
  return File;
}

/** Files picked in the composer: name, size, progress, error and a remove button. */
export function UploadList({ items, onRemove }: { items: Upload[]; onRemove: (key: string) => void }) {
  if (!items.length) return null;
  return (
    <ul aria-label="Attachments" className="flex flex-wrap gap-2">
      {items.map((u) => {
        const Icon = u.status === 'error' ? AlertCircle : iconFor(u.name, u.file?.mimeType ?? '');
        return (
          <li
            key={u.key}
            className={cn(
              'flex max-w-full min-w-0 items-center gap-2 rounded-md border py-1.5 pr-1 pl-2.5 text-[12.5px]',
              u.status === 'error' ? 'border-danger/40 bg-danger-50' : 'border-line bg-surface',
            )}
          >
            {u.status === 'uploading' ? (
              <Spinner size={14} className="text-primary" />
            ) : (
              <Icon aria-hidden className={cn('size-4 shrink-0', u.status === 'error' ? 'text-danger' : 'text-muted')} />
            )}
            <span className="min-w-0">
              <span className="block max-w-[220px] truncate font-semibold text-ink">{u.name}</span>
              <span className={cn('block text-[11.5px]', u.status === 'error' ? 'text-danger' : 'text-muted')}>
                {u.status === 'error' ? u.error : u.status === 'uploading' ? 'Uploading…' : formatBytes(u.size)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onRemove(u.key)}
              aria-label={`Remove ${u.name}`}
              title="Remove"
              className="ml-1 grid size-6 shrink-0 place-items-center rounded text-faint hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Attachments on a sent message: image thumbnails first, then file cards. */
export function AttachmentList({ items }: { items: Attachment[] }) {
  if (!items.length) return null;
  const images = items.filter((a) => a.isImage);
  const files = items.filter((a) => !a.isImage);
  return (
    <div className="mt-3 space-y-2">
      <p className="text-[11.5px] font-semibold text-muted">
        {items.length} attachment{items.length === 1 ? '' : 's'} · {formatBytes(items.reduce((sum, a) => sum + a.size, 0))}
      </p>
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {images.map((a) => (
            <li key={a.id}>
              <a
                href={fileUrl(a.url)}
                target="_blank"
                rel="noopener noreferrer"
                title={`${a.name} · ${formatBytes(a.size)}`}
                className="group block overflow-hidden rounded-md border border-line bg-subtle focus-visible:ring-2 focus-visible:ring-primary"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- served by the API, not by Next */}
                <img src={fileUrl(a.url)} alt={a.name} loading="lazy" className="h-28 w-auto max-w-[220px] object-cover transition group-hover:opacity-90" />
                <span className="block max-w-[220px] truncate border-t border-line bg-surface px-2 py-1 text-[11.5px] text-ink-2">{a.name}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((a) => {
            const Icon = iconFor(a.name, a.mimeType);
            return (
              <li key={a.id} className="min-w-0">
                <a
                  href={fileUrl(a.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={a.mimeType === 'application/pdf' ? undefined : a.name}
                  className="group flex max-w-full min-w-0 items-center gap-2.5 rounded-md border border-line bg-surface py-2 pr-3 pl-2.5 text-[12.5px] hover:border-primary-100 hover:bg-primary-50"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded bg-subtle text-muted group-hover:text-primary">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block max-w-[240px] truncate font-semibold text-ink">{a.name}</span>
                    <span className="block text-[11.5px] text-muted">{formatBytes(a.size)}</span>
                  </span>
                  <Download aria-hidden className="ml-1 size-4 shrink-0 text-faint group-hover:text-primary" />
                  <span className="sr-only">(download)</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
