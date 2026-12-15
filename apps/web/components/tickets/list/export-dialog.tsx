'use client';

import { EXPORT_COLUMNS, exportSchema, type ExportColumn, type ExportInput, type TicketListQuery } from '@helpdesk/api';
import { Alert, Button, Checkbox, Drawer, useToast } from '@helpdesk/ui';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, ListChecks, ListFilter } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { saveBlob } from '@/lib/download';
import { check, errorMessage } from '@/lib/errors';
import { RadioCards } from '@/components/common/radio-cards';

const ALL_COLUMNS = Object.keys(EXPORT_COLUMNS) as ExportColumn[];
const DEFAULT_COLUMNS: ExportColumn[] = ['displayId', 'subject', 'status', 'priority', 'requester', 'company', 'assignee', 'group', 'createdAt', 'slaState'];

export interface ExportTarget {
  selectedIds: string[];
  /** Current list query (filters, search and sort) */
  query: TicketListQuery;
  /** Tickets matching the query */
  total: number | undefined;
}

function ExportForm({ target, onClose }: { target: ExportTarget; onClose: () => void }) {
  const toast = useToast();
  const [scope, setScope] = useState<'selected' | 'filtered'>(target.selectedIds.length ? 'selected' : 'filtered');
  const [format, setFormat] = useState<ExportInput['format']>('xlsx');
  const [columns, setColumns] = useState<ExportColumn[]>(DEFAULT_COLUMNS);
  const [error, setError] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: (input: ExportInput) => api.tickets.export(input),
    onSuccess: ({ blob, fileName }) => {
      saveBlob(blob, fileName);
      toast.success(`Downloaded ${fileName}`);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = () => {
    // The schema keeps filters, search and sort and strips paging, which does not apply to an export
    const parsed = check(exportSchema, {
      ...(scope === 'selected' ? { ids: target.selectedIds } : { query: target.query }),
      columns: ALL_COLUMNS.filter((c) => columns.includes(c)),
      format,
    });
    if (!parsed.ok) return setError(Object.values(parsed.errors)[0] ?? 'Check the export settings');
    setError(null);
    run.mutate(parsed.data);
  };

  const toggle = (c: ExportColumn) => setColumns((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  return (
    <Drawer
      open
      onClose={onClose}
      variant="modal"
      size="lg"
      busy={run.isPending}
      title="Export tickets"
      description="Download a spreadsheet with the columns you need."
      onSubmit={submit}
      footer={
        <>
          <Button onClick={onClose} disabled={run.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={run.isPending} disabled={!columns.length}>
            Export {format === 'xlsx' ? 'Excel' : 'CSV'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && <Alert tone="danger">{error}</Alert>}
        <RadioCards
          legend="Tickets"
          columns={2}
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'selected',
              label: `Selected tickets (${target.selectedIds.length})`,
              icon: <ListChecks />,
              description: 'Only the rows you ticked',
              disabled: !target.selectedIds.length,
            },
            {
              value: 'filtered',
              label: `All matching tickets${target.total !== undefined ? ` (${target.total})` : ''}`,
              icon: <ListFilter />,
              description: 'Every ticket with the current filters and search',
            },
          ]}
        />
        <RadioCards
          legend="Format"
          columns={2}
          value={format}
          onChange={setFormat}
          options={[
            { value: 'xlsx', label: 'Excel (.xlsx)', icon: <FileSpreadsheet />, description: 'Formatted sheet with filters' },
            { value: 'csv', label: 'CSV (.csv)', icon: <FileText />, description: 'Plain text for other tools' },
          ]}
        />
        <fieldset>
          <div className="mb-2 flex items-center justify-between gap-3">
            <legend className="text-[12.5px] font-semibold text-ink-2">
              Columns{' '}
              <span className="font-normal text-muted">
                ({columns.length} of {ALL_COLUMNS.length})
              </span>
            </legend>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setColumns(ALL_COLUMNS)}>
                Select all
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setColumns([])}>
                Clear
              </Button>
            </div>
          </div>
          <div className="grid gap-x-4 gap-y-2.5 rounded-lg border border-line p-4 sm:grid-cols-2 md:grid-cols-3">
            {ALL_COLUMNS.map((c) => (
              <Checkbox key={c} label={EXPORT_COLUMNS[c]} checked={columns.includes(c)} onChange={() => toggle(c)} />
            ))}
          </div>
          {!columns.length && <p className="mt-1.5 text-[11.5px] font-medium text-danger">Choose at least one column</p>}
        </fieldset>
      </div>
    </Drawer>
  );
}

export function ExportDialog({ target, onClose }: { target: ExportTarget | null; onClose: () => void }) {
  if (!target) return null;
  return <ExportForm target={target} onClose={onClose} />;
}
