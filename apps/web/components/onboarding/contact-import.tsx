'use client';

/**
 * Import contacts from a CSV or Excel file into the public onboarding form, and export or download a template.
 * Public form rules apply: no session client, auth or app components here. The file is read in the browser.
 */
import { CONTACT_COLUMNS, contactsToCsv, MAX_ONBOARDING_CONTACTS, readContactRows, type ImportedContact } from '@helpdesk/api';
import { Alert, Badge, Button, Drawer, Menu, Toggle } from '@helpdesk/ui';
import { Download, FileSpreadsheet, FileUp, Upload } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { downloadCsv, downloadXlsx, readSpreadsheet, SPREADSHEET_ACCEPT, SpreadsheetError } from '@/lib/spreadsheet';

const rowsOf = (contacts: ImportedContact[]) => contacts.map((c) => CONTACT_COLUMNS.map((col) => c[col.field]));

export const downloadContactTemplate = () =>
  downloadXlsx(
    'Contacts',
    CONTACT_COLUMNS.map((c) => c.heading),
    [],
    'contacts-template.xlsx',
  );

/** Export menu: the contacts entered so far, as Excel or CSV */
export function ContactExportMenu({ contacts, fileBase }: { contacts: ImportedContact[]; fileBase: string }) {
  const filled = contacts.filter((c) => c.name.trim() || c.email.trim() || c.phone.trim() || c.whatsapp.trim());
  const base =
    fileBase
      .trim()
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'contacts';
  return (
    <Menu
      width={220}
      trigger={(props) => (
        <Button {...props} icon={<Download />} disabled={!filled.length} title={filled.length ? undefined : 'Add contacts first'}>
          Export
        </Button>
      )}
      items={[
        {
          key: 'xlsx',
          label: 'Excel (.xlsx)',
          icon: <FileSpreadsheet />,
          onSelect: () =>
            void downloadXlsx(
              'Contacts',
              CONTACT_COLUMNS.map((c) => c.heading),
              rowsOf(filled),
              `${base}-contacts.xlsx`,
            ),
        },
        { key: 'csv', label: 'CSV', icon: <FileSpreadsheet />, onSelect: () => downloadCsv(contactsToCsv(filled), `${base}-contacts.csv`) },
      ]}
    />
  );
}

type Loaded = { fileName: string; table: string[][] };

function RowStatus({ problem }: { problem: string | null }) {
  return problem ? (
    <span className="text-warning-700">
      <span className="font-semibold">Skipped:</span> {problem}
    </span>
  ) : (
    <span className="font-semibold text-success-700">Ready</span>
  );
}

/**
 * Pick a file, preview every row (Ready or Skipped with the reason) and add the good ones.
 * `existing`: the other contacts already on the form. `reservedEmails`: e.g. the main contact's email.
 */
export function ContactImportDialog({
  open,
  onClose,
  existing,
  reservedEmails,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  existing: ImportedContact[];
  reservedEmails: string[];
  onImport: (contacts: ImportedContact[], replace: boolean) => void;
}) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [replace, setReplace] = useState(false);
  const existingFilled = existing.filter((c) => c.name.trim() || c.email.trim() || c.phone.trim() || c.whatsapp.trim());

  const result = useMemo(() => {
    if (!loaded) return null;
    const emails = [...reservedEmails, ...(replace ? [] : existingFilled.map((c) => c.email))];
    return readContactRows(loaded.table, emails);
  }, [loaded, replace, reservedEmails, existingFilled]);

  const ready = result?.ok ? result.rows.filter((r) => !r.problem) : [];
  const skipped = result?.ok ? result.rows.filter((r) => r.problem) : [];
  const room = MAX_ONBOARDING_CONTACTS - (replace ? 0 : existingFilled.length);
  const adding = ready.slice(0, Math.max(0, room));

  const reset = () => {
    setLoaded(null);
    setError(null);
    setReplace(false);
    if (fileRef.current) fileRef.current.value = '';
  };
  const close = () => {
    reset();
    onClose();
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      setLoaded({ fileName: file.name, table: await readSpreadsheet(file) });
    } catch (err) {
      setLoaded(null);
      setError(err instanceof SpreadsheetError ? err.message : 'The file could not be read. Save it as CSV or .xlsx and try again.');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirm = () => {
    onImport(
      adding.map((r) => r.contact),
      replace,
    );
    close();
  };

  return (
    <Drawer
      open={open}
      onClose={close}
      variant="modal"
      size="lg"
      title="Import contacts"
      description="From a CSV or Excel file. Nothing is sent until you submit the form."
      footer={
        loaded && result?.ok ? (
          <>
            <Button onClick={reset}>Choose another file</Button>
            <Button variant="primary" icon={<Upload />} disabled={!adding.length} onClick={confirm}>
              {adding.length ? `Add ${adding.length} ${adding.length === 1 ? 'contact' : 'contacts'}` : 'Nothing to add'}
            </Button>
          </>
        ) : (
          <Button onClick={close}>Cancel</Button>
        )
      }
    >
      {!loaded || !result?.ok ? (
        <div className="grid gap-4">
          {(error || (result && !result.ok)) && (
            <Alert tone="danger" title="This file can’t be imported">
              {error ?? (result && !result.ok ? result.message : '')}
            </Alert>
          )}
          <label
            htmlFor={inputId}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void pick(e.dataTransfer.files[0]);
            }}
            className="grid cursor-pointer place-items-center gap-2 rounded-lg border-2 border-dashed border-line bg-subtle/60 px-4 py-8 text-center transition hover:border-primary/50 hover:bg-primary-50/50 focus-within:border-primary"
          >
            <FileUp aria-hidden className="size-8 text-primary" />
            <span className="text-[14px] font-semibold text-heading">{reading ? 'Reading the file…' : 'Choose a file, or drop it here'}</span>
            <span className="text-[12.5px] text-muted">CSV or Excel (.xlsx), up to 1 MB</span>
            <input
              ref={fileRef}
              id={inputId}
              type="file"
              accept={SPREADSHEET_ACCEPT}
              className="sr-only"
              disabled={reading}
              onChange={(e) => void pick(e.target.files?.[0])}
            />
          </label>
          <div className="rounded-md bg-subtle px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-2">
            <p className="font-semibold text-heading">How the file should look</p>
            <p className="mt-1">
              The first row holds the headings: <span className="font-semibold">Full name</span>, <span className="font-semibold">Email</span>,{' '}
              <span className="font-semibold">Phone</span>, <span className="font-semibold">WhatsApp</span> and <span className="font-semibold">Job title</span>
              , in any order. Similar headings such as First name / Last name, Mobile or Designation work too. Each contact needs a name and an email, phone or
              WhatsApp number.
            </p>
            <Button size="sm" className="mt-2.5" icon={<Download />} onClick={() => void downloadContactTemplate()}>
              Download the template
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <FileSpreadsheet aria-hidden className="size-4 text-primary" />
            <span className="min-w-0 truncate font-semibold text-heading">{loaded.fileName}</span>
            <Badge tone="green" size="sm">
              {ready.length} ready
            </Badge>
            {skipped.length > 0 && (
              <Badge tone="amber" size="sm">
                {skipped.length} skipped
              </Badge>
            )}
          </div>
          {existingFilled.length > 0 && (
            <Toggle
              checked={replace}
              onChange={setReplace}
              label={`Replace the ${existingFilled.length} ${existingFilled.length === 1 ? 'contact' : 'contacts'} already added`}
              description="Off: the file’s contacts are added after them."
            />
          )}
          {ready.length > adding.length && (
            <Alert tone="warning">
              The form takes up to {MAX_ONBOARDING_CONTACTS} other contacts, so only the first {adding.length} ready{' '}
              {adding.length === 1 ? 'row is' : 'rows are'} added. Send us the rest after we set up your account.
            </Alert>
          )}
          {result.ignoredColumns.length > 0 && (
            <p className="text-[12.5px] text-muted">Not imported: {result.ignoredColumns.join(', ')} (no matching field on the form).</p>
          )}
          <div className="max-h-[46dvh] overflow-auto rounded-md border border-line">
            <table className="w-full text-left text-[12.5px]">
              <caption className="sr-only">Rows in {loaded.fileName}</caption>
              <thead className="sticky top-0 bg-subtle text-[11px] font-bold tracking-[0.06em] text-muted uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Row
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Contact
                  </th>
                  <th scope="col" className="hidden px-3 py-2 sm:table-cell">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Skipped rows first, so problems aren't lost at the bottom of a long file */}
                {[...skipped, ...ready].map((r) => (
                  <tr key={r.line} className="border-t border-line-soft align-top">
                    <td className="px-3 py-2 text-muted tabular-nums">{r.line}</td>
                    <td className="min-w-0 px-3 py-2">
                      <span className="block font-semibold text-heading [overflow-wrap:anywhere]">{r.contact.name || '—'}</span>
                      {r.contact.email && <span className="block text-muted [overflow-wrap:anywhere]">{r.contact.email}</span>}
                      <span className="block text-muted [overflow-wrap:anywhere]">
                        {[r.contact.phone || r.contact.whatsapp, r.contact.jobTitle].filter(Boolean).join(' · ') || (r.contact.email ? '' : '—')}
                      </span>
                      {/* Phones: the status sits under the contact instead of in its own column */}
                      <span className="mt-0.5 block sm:hidden">
                        <RowStatus problem={r.problem} />
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell">
                      <RowStatus problem={r.problem} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Drawer>
  );
}
