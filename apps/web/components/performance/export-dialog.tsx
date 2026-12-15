'use client';

import {
  PERFORMANCE_EXPORT_COLUMNS,
  PERFORMANCE_EXPORT_MAX_DAYS,
  PERFORMANCE_EXPORT_SECTION_INFO,
  PERFORMANCE_EXPORT_SECTIONS,
  performanceExportColumns,
  performanceExportSchema,
  viewsOthers,
  type PerformanceExportInput,
  type PerformanceExportPeriod,
  type PerformanceExportSection,
  type PerformanceRange,
} from '@helpdesk/api';
import { Alert, Button, Checkbox, cn, Drawer, Field, Input, Segmented, Skeleton, useToast } from '@helpdesk/ui';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, ListChecks, Users } from 'lucide-react';
import { useState } from 'react';
import { FormGrid } from '@/components/common/bits';
import { RadioCards } from '@/components/common/radio-cards';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { saveBlob } from '@/lib/download';
import { check, errorMessage } from '@/lib/errors';
import { usePerformanceOverview } from '@/lib/queries';

const PERIOD_LABEL: Record<PerformanceExportPeriod, string> = { today: 'Today', '7d': '7 days', '30d': '30 days', custom: 'Custom' };

/** yyyy-mm-dd in local time, for date inputs */
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Columns = { [S in PerformanceExportSection]: string[] };
const allColumns = (s: PerformanceExportSection) => performanceExportColumns(s) as string[];

/** One part of the export and its columns. In Excel parts are ticked; in CSV one is chosen above. */
function PartCard({
  section,
  included,
  onIncluded,
  columns,
  onColumns,
  error,
  selectable,
}: {
  section: PerformanceExportSection;
  included: boolean;
  onIncluded: (on: boolean) => void;
  columns: string[];
  onColumns: (cols: string[]) => void;
  error?: string;
  /** Excel: a checkbox includes the part. CSV: the part was chosen above, so no checkbox. */
  selectable: boolean;
}) {
  const info = PERFORMANCE_EXPORT_SECTION_INFO[section];
  const labels = PERFORMANCE_EXPORT_COLUMNS[section] as Record<string, string>;
  const all = allColumns(section);
  const toggle = (c: string) => onColumns(columns.includes(c) ? columns.filter((x) => x !== c) : [...columns, c]);
  return (
    <section className={cn('rounded-lg border', included ? 'border-line' : 'border-line-soft bg-subtle/50')}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3">
        {selectable ? (
          <Checkbox
            checked={included}
            onChange={(e) => onIncluded(e.target.checked)}
            aria-label={`Include ${info.label}`}
            label={info.label}
            description={info.description}
          />
        ) : (
          <div>
            <p className="text-[13px] font-semibold text-heading">{info.label}</p>
            <p className="text-[12px] text-muted">{info.description}</p>
          </div>
        )}
        {included && (
          <span className="text-[12px] text-muted tabular-nums">
            {columns.length} of {all.length} columns
          </span>
        )}
      </div>
      {included && (
        <fieldset className="border-t border-line-soft px-4 pt-3 pb-4">
          <legend className="sr-only">{info.label} columns</legend>
          <div className="mb-2 flex justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={() => onColumns(all)}>
              Select all
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onColumns([])}>
              Clear
            </Button>
          </div>
          <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 md:grid-cols-3">
            {all.map((c) => (
              <Checkbox key={c} label={labels[c]} checked={columns.includes(c)} onChange={() => toggle(c)} />
            ))}
          </div>
          {error && <p className="mt-2 text-[11.5px] font-medium text-danger">{error}</p>}
        </fieldset>
      )}
    </section>
  );
}

/** Opens with the page's period, and the agent being viewed pre-ticked if any. */
export function PerformanceExportDialog({ range, agentId, onClose }: { range: PerformanceRange; agentId: string | null; onClose: () => void }) {
  const me = useMe();
  const toast = useToast();
  const others = viewsOthers(me.permissions);
  // The agents the viewer can see, as on the page (already loaded there)
  const overview = usePerformanceOverview({ range }, others);
  const agents = overview.data?.rows.map((r) => r.agent) ?? [];

  const [who, setWho] = useState<'all' | 'chosen'>(agentId ? 'chosen' : 'all');
  const [chosen, setChosen] = useState<string[]>(agentId ? [agentId] : []);
  const [period, setPeriod] = useState<PerformanceExportPeriod>(range);
  const today = ymd(new Date());
  const [from, setFrom] = useState(() => ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [to, setTo] = useState(today);
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [included, setIncluded] = useState<PerformanceExportSection[]>(['summary', 'tickets']);
  const [csvPart, setCsvPart] = useState<PerformanceExportSection>('tickets');
  const [columns, setColumns] = useState<Columns>({ summary: allColumns('summary'), tickets: allColumns('tickets'), entries: allColumns('entries') });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);

  // A pre-ticked agent the viewer cannot see (a stale link) is dropped once the list loads
  const picked = overview.data ? chosen.filter((id) => agents.some((a) => a.id === id)) : chosen;
  const parts = format === 'csv' ? [csvPart] : PERFORMANCE_EXPORT_SECTIONS.filter((s) => included.includes(s));
  const forOne = !others || (who === 'chosen' && picked.length === 1);

  const run = useMutation({
    mutationFn: (input: PerformanceExportInput) => api.performance.export(input),
    onSuccess: ({ blob, fileName }) => {
      saveBlob(blob, fileName);
      toast.success(`Downloaded ${fileName}`);
      onClose();
    },
    onError: (e) => setFailure(errorMessage(e)),
  });

  const submit = () => {
    const input: PerformanceExportInput = {
      // Left out: everyone the viewer can see (for an agent who sees only themselves, that is them)
      ...(others && who === 'chosen' ? { agentIds: picked } : {}),
      period,
      ...(period === 'custom' ? { from, to } : {}),
      format,
      // Columns in file order, whatever order they were ticked in
      ...Object.fromEntries(parts.map((s) => [s, allColumns(s).filter((c) => columns[s].includes(c))])),
    };
    const parsed = check(performanceExportSchema, input);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFailure(null);
      return;
    }
    setErrors({});
    setFailure(null);
    run.mutate(input);
  };

  const clear = (...keys: string[]) => setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))));
  const toggleAgent = (id: string) => {
    setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    clear('agentIds');
  };

  return (
    <Drawer
      open
      onClose={onClose}
      variant="modal"
      size="lg"
      busy={run.isPending}
      title="Export performance"
      description="Download a report of tickets worked and time logged, with the parts and columns you need."
      onSubmit={submit}
      footer={
        <>
          <Button onClick={onClose} disabled={run.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={run.isPending}>
            Export {format === 'xlsx' ? 'Excel' : 'CSV'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {failure && <Alert tone="danger">{failure}</Alert>}

        {others ? (
          <div className="space-y-3">
            <RadioCards
              legend="Agents"
              columns={2}
              value={who}
              onChange={(v) => {
                setWho(v);
                clear('agentIds');
              }}
              options={[
                {
                  value: 'all',
                  label: `All agents you can see${overview.data ? ` (${agents.length})` : ''}`,
                  icon: <Users />,
                  description: 'Everyone on the Performance page',
                },
                {
                  value: 'chosen',
                  label: `Choose agents${who === 'chosen' ? ` (${picked.length})` : ''}`,
                  icon: <ListChecks />,
                  description: 'Only the agents you tick, e.g. one person',
                },
              ]}
            />
            {who === 'chosen' && (
              <fieldset className="rounded-lg border border-line p-4">
                <legend className="sr-only">Agents to export</legend>
                <div className="mb-2 flex justify-end gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setChosen(agents.map((a) => a.id));
                      clear('agentIds');
                    }}
                  >
                    Select all
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setChosen([])}>
                    Clear
                  </Button>
                </div>
                {overview.data ? (
                  <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                    {agents.map((a) => (
                      <Checkbox
                        key={a.id}
                        label={a.id === me.id ? `${a.name} (you)` : a.name}
                        description={a.active ? a.roleName : `${a.roleName} · Deactivated`}
                        checked={chosen.includes(a.id)}
                        onChange={() => toggleAgent(a.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <Skeleton className="h-16 w-full" />
                )}
                {errors.agentIds && <p className="mt-2 text-[11.5px] font-medium text-danger">{errors.agentIds}</p>}
              </fieldset>
            )}
          </div>
        ) : (
          <p className="rounded-md bg-subtle px-3.5 py-2.5 text-[12.5px] text-ink-2">The report covers your own work.</p>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12.5px] font-semibold text-ink-2">Period</p>
            <Segmented
              label="Period"
              value={period}
              onChange={(v) => {
                setPeriod(v);
                clear('from', 'to');
              }}
              options={(['today', '7d', '30d', 'custom'] as const).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))}
            />
          </div>
          {period === 'custom' && (
            <FormGrid>
              <Field label="First day" required error={errors.from}>
                <Input
                  type="date"
                  max={today}
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    clear('from', 'to');
                  }}
                />
              </Field>
              <Field
                label="Last day"
                required
                error={errors.to}
                hint={errors.to ? undefined : `Both days included, up to ${PERFORMANCE_EXPORT_MAX_DAYS} days.`}
              >
                <Input
                  type="date"
                  max={today}
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    clear('from', 'to');
                  }}
                />
              </Field>
            </FormGrid>
          )}
        </div>

        <RadioCards
          legend="Format"
          columns={2}
          value={format}
          onChange={(v) => {
            setFormat(v);
            clear('sections');
            // Switching to CSV keeps the first part that was ticked
            if (v === 'csv' && included.length) setCsvPart(PERFORMANCE_EXPORT_SECTIONS.find((s) => included.includes(s))!);
          }}
          options={[
            { value: 'xlsx', label: 'Excel (.xlsx)', icon: <FileSpreadsheet />, description: 'A sheet per part, with an About sheet and totals' },
            { value: 'csv', label: 'CSV (.csv)', icon: <FileText />, description: 'One part as plain data for other tools' },
          ]}
        />

        {format === 'csv' && (
          <RadioCards
            legend="Part to export"
            columns={3}
            value={csvPart}
            onChange={setCsvPart}
            options={PERFORMANCE_EXPORT_SECTIONS.map((s) => ({ value: s, label: PERFORMANCE_EXPORT_SECTION_INFO[s].label }))}
          />
        )}

        <div className="space-y-2.5">
          {format === 'xlsx' && <p className="text-[12.5px] font-semibold text-ink-2">Contents</p>}
          {(format === 'csv' ? [csvPart] : PERFORMANCE_EXPORT_SECTIONS).map((s) => (
            <PartCard
              key={s}
              section={s}
              selectable={format === 'xlsx'}
              included={parts.includes(s)}
              onIncluded={(on) => {
                setIncluded((list) => (on ? [...list, s] : list.filter((x) => x !== s)));
                clear('sections', s);
              }}
              columns={columns[s]}
              onColumns={(cols) => {
                setColumns((c) => ({ ...c, [s]: cols }));
                clear(s);
              }}
              error={errors[s]}
            />
          ))}
          {errors.sections && <p className="text-[11.5px] font-medium text-danger">{errors.sections}</p>}
        </div>

        <p className="text-[12px] text-muted">
          {forOne ? 'The file is named after the agent. ' : ''}Figures match the Performance page. Tickets you can’t open show their number only, and live
          “working now” data is not included.
        </p>
      </div>
    </Drawer>
  );
}
