/**
 * Contacts from a client's spreadsheet (CSV or Excel) for the onboarding form. Pure functions: the web app reads the
 * file in the browser, then this matches the columns, tidies the values and checks every row with the form's rules.
 */
import { fieldErrors, onboardingContactRowSchema } from './schemas';

export type ContactImportField = 'name' | 'email' | 'phone' | 'whatsapp' | 'jobTitle';

/** Column headings in the template, in this order; also what Export writes */
export const CONTACT_COLUMNS: { field: ContactImportField; heading: string }[] = [
  { field: 'name', heading: 'Full name' },
  { field: 'email', heading: 'Email' },
  { field: 'phone', heading: 'Phone' },
  { field: 'whatsapp', heading: 'WhatsApp' },
  { field: 'jobTitle', heading: 'Job title' },
];

/** Headings people use for each field, compared without case, spaces or punctuation */
const ALIASES: Record<ContactImportField | 'firstName' | 'lastName', string[]> = {
  name: ['name', 'fullname', 'contactname', 'contact', 'employeename', 'staffname', 'person'],
  firstName: ['firstname', 'givenname', 'forename'],
  lastName: ['lastname', 'surname', 'familyname'],
  email: ['email', 'emailaddress', 'mail', 'workemail', 'businessemail', 'emailid'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'mobileno', 'tel', 'telephone', 'contactnumber', 'cell', 'cellphone', 'officephone'],
  whatsapp: ['whatsapp', 'whatsappnumber', 'whatsappno', 'wa'],
  jobTitle: ['jobtitle', 'title', 'position', 'designation', 'role', 'jobrole', 'department'],
};

const key = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]/g, '');

export interface ImportedContact {
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
  jobTitle: string;
}

export interface ContactImportRow {
  /** Row number in the file (1 = the heading row), for the preview */
  line: number;
  contact: ImportedContact;
  /** Why the row is skipped; null when it can be added */
  problem: string | null;
}

export type ContactImportResult = { ok: true; rows: ContactImportRow[]; ignoredColumns: string[] } | { ok: false; message: string };

/** Phone numbers as people type them: "(04) 123-4567", "+971.50.123.4567". Keeps digits, +, spaces and dashes. */
function tidyPhone(value: string): string {
  return value.replace(/[().]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Reads rows (the first non-empty row is the heading row) into contacts and checks each one.
 * `existingEmails`: emails already on the form, so a re-import doesn't add the same person twice.
 */
export function readContactRows(table: string[][], existingEmails: string[] = []): ContactImportResult {
  const start = table.findIndex((r) => r.some((c) => c.trim()));
  if (start < 0) return { ok: false, message: 'The file is empty.' };
  const headings = table[start]!.map((h) => key(h));

  const columnOf = (field: keyof typeof ALIASES) => headings.findIndex((h) => h && ALIASES[field].includes(h));
  const cols = {
    name: columnOf('name'),
    firstName: columnOf('firstName'),
    lastName: columnOf('lastName'),
    email: columnOf('email'),
    phone: columnOf('phone'),
    whatsapp: columnOf('whatsapp'),
    jobTitle: columnOf('jobTitle'),
  };
  if (cols.name < 0 && cols.firstName < 0) {
    return { ok: false, message: 'No name column found. The first row needs headings such as Full name, Email, Phone, WhatsApp and Job title.' };
  }
  if (cols.email < 0 && cols.phone < 0 && cols.whatsapp < 0) {
    return { ok: false, message: 'No Email, Phone or WhatsApp column found. Add at least one, with its heading in the first row.' };
  }
  const used = new Set(Object.values(cols).filter((i) => i >= 0));
  const ignoredColumns = table[start]!.filter((h, i) => h.trim() && !used.has(i)).map((h) => h.trim());

  const seen = new Set(existingEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const rows: ContactImportRow[] = [];
  table.slice(start + 1).forEach((cells, i) => {
    // A leading apostrophe is how our CSV export keeps "=…" and "+…" values from being read as formulas
    const cell = (col: number) =>
      col >= 0
        ? (cells[col] ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/^'(?=[=+\-@])/, '')
        : '';
    if (!cells.some((c) => c.trim())) return;
    const name = cell(cols.name) || [cell(cols.firstName), cell(cols.lastName)].filter(Boolean).join(' ');
    const contact: ImportedContact = {
      name,
      email: cell(cols.email)
        .toLowerCase()
        .replace(/^mailto:/, ''),
      phone: tidyPhone(cell(cols.phone)),
      whatsapp: tidyPhone(cell(cols.whatsapp)),
      jobTitle: cell(cols.jobTitle),
    };
    let problem: string | null = null;
    if (!contact.name) problem = 'No name';
    else if (!contact.email && !contact.phone && !contact.whatsapp) problem = 'No email, phone or WhatsApp';
    else {
      const parsed = onboardingContactRowSchema.safeParse(contact);
      if (!parsed.success) problem = Object.values(fieldErrors(parsed.error))[0] ?? 'Check this row';
      else if (contact.email && seen.has(contact.email)) problem = 'Email already added';
    }
    if (!problem && contact.email) seen.add(contact.email);
    rows.push({ line: start + i + 2, contact, problem });
  });
  if (!rows.length) return { ok: false, message: 'No contacts found under the heading row.' };
  return { ok: true, rows, ignoredColumns };
}

/** Splits CSV text (comma, semicolon or tab separated; quoted values may hold separators and line breaks) */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.sort((a, b) => b[1] - a[1])[0]![1] > 0 ? counts[0]![0] : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        value += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else value += ch;
    } else if (ch === '"' && value === '') quoted = true;
    else if (ch === delimiter) {
      row.push(value);
      value = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else value += ch;
  }
  if (value !== '' || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

/** CSV text for contacts, with a byte-order mark so Excel opens accents and Arabic names correctly */
export function contactsToCsv(contacts: ImportedContact[]): string {
  // Values starting with = + - @ get an apostrophe so a spreadsheet never runs them as formulas (import removes it)
  const safe = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v);
  const quote = (v: string) => (/[",;\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [CONTACT_COLUMNS.map((c) => c.heading), ...contacts.map((c) => CONTACT_COLUMNS.map((col) => safe(c[col.field] ?? '')))];
  return `﻿${lines.map((l) => l.map(quote).join(',')).join('\r\n')}\r\n`;
}
