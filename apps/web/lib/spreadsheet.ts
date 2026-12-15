/**
 * Reads and writes small spreadsheets in the browser (CSV and Excel .xlsx). Nothing is uploaded: the file is read on
 * the person's device. ExcelJS is loaded only when an Excel file is read or written, so pages don't carry it.
 */
import { parseCsv } from '@helpdesk/api';

export const SPREADSHEET_MAX_BYTES = 1024 * 1024;
export const SPREADSHEET_ACCEPT = '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export class SpreadsheetError extends Error {}

type ExcelJSModule = typeof import('exceljs');

/** ExcelJS's own browser build: its main entry is the Node build, which needs server-only packages */
async function excel(): Promise<ExcelJSModule> {
  // @ts-expect-error the prebuilt browser bundle ships without type declarations; it has the same API
  const mod = (await import('exceljs/dist/exceljs.min.js')) as { default?: ExcelJSModule } & ExcelJSModule;
  return mod.default ?? mod;
}

/** Plain text of an ExcelJS cell value: rich text, links and formula results included */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  // Long numbers such as 971501234567 (phones typed without +) keep every digit
  if (typeof value === 'number') return Number.isInteger(value) ? value.toFixed(0) : String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as { richText?: { text: string }[]; text?: unknown; result?: unknown; hyperlink?: string };
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if (v.text !== undefined) return cellText(v.text);
    if (v.result !== undefined) return cellText(v.result);
    if (v.hyperlink) return v.hyperlink;
  }
  return '';
}

/** The first sheet of a .csv or .xlsx file, as rows of text */
export async function readSpreadsheet(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (file.size > SPREADSHEET_MAX_BYTES) throw new SpreadsheetError('The file is larger than 1 MB. Split it, or keep only the contact columns.');
  if (name.endsWith('.xls'))
    throw new SpreadsheetError('Old Excel files (.xls) can’t be read. In Excel, choose File → Save As → Excel Workbook (.xlsx) or CSV.');
  if (name.endsWith('.csv') || file.type === 'text/csv') return parseCsv(await file.text());
  if (!name.endsWith('.xlsx')) throw new SpreadsheetError('Choose a CSV or Excel (.xlsx) file.');

  const ExcelJS = await excel();
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new SpreadsheetError('This Excel file could not be read. Open it in Excel and save it again as .xlsx or CSV.');
  }
  const sheet = workbook.worksheets.find((ws) => ws.state === 'visible' && ws.actualRowCount > 0) ?? workbook.worksheets[0];
  if (!sheet) throw new SpreadsheetError('The workbook has no sheets.');
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const cells: string[] = [];
    for (let c = 1; c <= sheet.columnCount; c++) cells.push(cellText(row.getCell(c).value).trim());
    rows[rowNumber - 1] = cells;
  });
  return Array.from(rows, (r) => r ?? []);
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(text: string, fileName: string) {
  download(new Blob([text], { type: 'text/csv;charset=utf-8' }), fileName);
}

/** An .xlsx with one sheet: a bold heading row, then the rows; every cell is text, so phone numbers keep their + */
export async function downloadXlsx(sheetName: string, headings: string[], rows: string[][], fileName: string) {
  const ExcelJS = await excel();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = headings.map((h) => ({ header: h, key: h, width: Math.max(14, h.length + 4), style: { numFmt: '@' } }));
  sheet.getRow(1).font = { bold: true };
  for (const r of rows) sheet.addRow(r);
  sheet.columns.forEach((col, i) => {
    const longest = Math.max(headings[i]!.length, ...rows.map((r) => (r[i] ?? '').length));
    col.width = Math.min(48, Math.max(14, longest + 2));
  });
  const buffer = await workbook.xlsx.writeBuffer();
  download(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}
