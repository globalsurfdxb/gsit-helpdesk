/** Ticket export to Excel (.xlsx) or CSV, with the columns the agent ticked. */
import ExcelJS from 'exceljs';
import { EXPORT_COLUMNS, PRIORITY_LABELS, SLA_LABELS, SOURCE_LABELS, type ExportColumn, type ExportInput } from '@helpdesk/api';
import { requirePermission, type Ctx } from './access';
import { db } from './db';
import { invalid } from './errors';
import { toTicketSummary } from './serialize';
import { filterTickets, visibleTicket } from './tickets';

type Cell = string | number | Date | null;

const hours = (seconds: number) => Math.round((seconds / 3600) * 100) / 100;

function rowFor(ticketId: string, columns: ExportColumn[]): Cell[] {
  const t = db.tickets.find((x) => x.id === ticketId)!;
  const s = toTicketSummary(t);
  const entries = db.timeEntries.filter((e) => e.ticketId === t.id);
  const seconds = (billableOnly: boolean) =>
    entries
      .filter((e) => !billableOnly || e.billable)
      .reduce((sum, e) => sum + (e.endedAt ? e.durationSeconds : Math.floor((Date.now() - new Date(e.startedAt).getTime()) / 1000)), 0);
  const current = s.sla.firstResponse.completedAt ? s.sla.resolution : s.sla.firstResponse;

  const values: Record<ExportColumn, Cell> = {
    displayId: s.displayId,
    subject: s.subject,
    status: s.status.name,
    priority: PRIORITY_LABELS[s.priority],
    source: SOURCE_LABELS[s.source],
    category: s.category?.name ?? null,
    tags: s.tags.join(', ') || null,
    requester: s.requester.name,
    requesterEmail: s.requester.email,
    company: s.company?.name ?? null,
    vip: s.requester.vip ? 'Yes' : 'No',
    assignee: s.assignee?.name ?? 'Unassigned',
    group: s.group?.name ?? null,
    createdAt: new Date(s.createdAt),
    lastActivityAt: new Date(s.lastActivityAt),
    firstResponseDue: new Date(s.sla.firstResponse.dueAt),
    resolutionDue: new Date(s.sla.resolution.dueAt),
    slaState: SLA_LABELS[current.state],
    timeLogged: hours(seconds(false)),
    billableTime: hours(seconds(true)),
  };
  return columns.map((c) => values[c]);
}

function csvEscape(value: Cell): string {
  if (value === null) return '';
  const text = value instanceof Date ? value.toISOString() : String(value);
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function exportTickets(ctx: Ctx, input: ExportInput): Promise<{ body: Buffer; fileName: string; contentType: string }> {
  requirePermission(ctx, 'tickets.export');
  const ids = input.ids?.length ? input.ids.map((id) => visibleTicket(ctx, id).id) : filterTickets(ctx, input.query ?? {}).map((t) => t.id);
  if (!ids.length) throw invalid('No tickets to export with these filters');

  const header = input.columns.map((c) => EXPORT_COLUMNS[c]);
  const rows = ids.map((id) => rowFor(id, input.columns));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

  if (input.format === 'csv') {
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
    return { body: Buffer.from(`﻿${csv}`, 'utf8'), fileName: `tickets-${stamp}.csv`, contentType: 'text/csv; charset=utf-8' };
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GSIT Helpdesk';
  const sheet = workbook.addWorksheet('Tickets', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = input.columns.map((c) => ({
    header: EXPORT_COLUMNS[c],
    key: c,
    width: c === 'subject' ? 48 : c.endsWith('At') || c.endsWith('Due') ? 20 : 18,
    style: c.endsWith('At') || c.endsWith('Due') ? { numFmt: 'dd mmm yyyy hh:mm' } : {},
  }));
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF28469A' } };
  sheet.addRows(rows);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: input.columns.length } };
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    body: Buffer.from(buffer),
    fileName: `tickets-${stamp}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
