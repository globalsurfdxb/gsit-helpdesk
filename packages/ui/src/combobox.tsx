'use client';

import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { useCallback, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn';
import { controlClass, useFieldControl } from './form';
import { useDismiss } from './use-dismiss';

export interface ComboOption {
  value: string;
  label: string;
  /** Second line in the list, e.g. an email */
  description?: string;
  /** Leading element, e.g. an avatar or colour dot */
  leading?: ReactNode;
  /** Extra text matched by search */
  keywords?: string;
  disabled?: boolean;
}

interface BaseProps {
  options: ComboOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
  /** Message when nothing matches */
  emptyText?: string;
  /** Reports the typed text, for server-side search */
  onSearch?: (text: string) => void;
}

const NONE = '__none__';

const matches = (o: ComboOption, text: string) => {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  return `${o.label} ${o.description ?? ''} ${o.keywords ?? ''}`.toLowerCase().includes(q);
};

/** Shared listbox behaviour: filtering, active option, keyboard and dismissal. */
function useListbox(options: ComboOption[], extra?: ComboOption | null) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const filtered = useMemo(() => {
    const list = options.filter((o) => matches(o, text));
    return extra ? [...list, extra] : list;
  }, [options, text, extra]);

  const move = (delta: number) => {
    if (!filtered.length) return;
    setActive((i) => (i + delta + filtered.length) % filtered.length);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, onPick: (o: ComboOption) => void) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Enter' && open) {
      const option = filtered[active];
      if (option && !option.disabled) {
        e.preventDefault();
        onPick(option);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return { open, setOpen, text, setText, active, setActive, filtered, onKeyDown };
}

function OptionList({
  id,
  options,
  active,
  isSelected,
  onPick,
  onHover,
  emptyText,
}: {
  id: string;
  options: ComboOption[];
  active: number;
  isSelected: (o: ComboOption) => boolean;
  onPick: (o: ComboOption) => void;
  onHover: (i: number) => void;
  emptyText: string;
}) {
  return (
    <ul
      id={id}
      role="listbox"
      className="absolute top-full right-0 left-0 z-50 mt-1.5 max-h-72 animate-pop-in overflow-y-auto rounded-lg border border-line bg-surface p-1.5 shadow-pop"
    >
      {options.length === 0 && <li className="px-3 py-2.5 text-[13px] text-muted">{emptyText}</li>}
      {options.map((o, i) => {
        const selected = isSelected(o);
        return (
          <li
            key={o.value}
            id={`${id}-${i}`}
            role="option"
            aria-selected={selected}
            aria-disabled={o.disabled || undefined}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => !o.disabled && onPick(o)}
            onPointerMove={() => onHover(i)}
            className={cn(
              'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px]',
              i === active && 'bg-primary-50',
              o.disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            {o.leading}
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate', selected ? 'font-semibold text-primary' : 'text-ink')}>{o.label}</span>
              {o.description && <span className="block truncate text-[11.5px] text-muted">{o.description}</span>}
            </span>
            {selected && <Check aria-hidden className="size-4 shrink-0 text-primary" />}
          </li>
        );
      })}
    </ul>
  );
}

export interface ComboboxProps extends BaseProps {
  value: string | null;
  onChange: (value: string | null) => void;
  /** Offer "None" to clear the value */
  clearable?: boolean;
  /** Label shown for a null value when clearable */
  noneLabel?: string;
}

/** Searchable single select (GS HRMS SearchSelect), WAI-ARIA combobox pattern. */
export function Combobox({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  disabled,
  clearable = false,
  noneLabel = 'None',
  className,
  emptyText = 'No matches',
  onSearch,
  ...rest
}: ComboboxProps) {
  const a11y = useFieldControl(rest);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? null;

  const withNone = useMemo(
    () => (clearable ? [{ value: NONE, label: noneLabel } satisfies ComboOption, ...options] : options),
    [clearable, noneLabel, options],
  );
  const lb = useListbox(withNone);
  const { setOpen, setText } = lb;
  const pick = (o: ComboOption) => {
    onChange(o.value === NONE ? null : o.value);
    setOpen(false);
    setText('');
    onSearch?.('');
  };
  const close = useCallback(() => {
    setOpen(false);
    setText('');
  }, [setOpen, setText]);
  useDismiss(lb.open, [wrapRef], close);

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <div className="relative">
        {!lb.open && selected?.leading && <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">{selected.leading}</span>}
        <input
          ref={inputRef}
          {...a11y}
          aria-label={rest['aria-label']}
          role="combobox"
          aria-expanded={lb.open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={lb.open && lb.filtered[lb.active] ? `${listId}-${lb.active}` : undefined}
          autoComplete="off"
          disabled={disabled}
          value={lb.open ? lb.text : (selected?.label ?? '')}
          placeholder={lb.open ? (selected?.label ?? placeholder) : clearable && value === null ? noneLabel : placeholder}
          onChange={(e) => {
            lb.setText(e.target.value);
            lb.setActive(0);
            lb.setOpen(true);
            onSearch?.(e.target.value);
          }}
          onFocus={() => {
            const i = withNone.findIndex((o) => (o.value === NONE ? value === null : o.value === value));
            lb.setActive(Math.max(0, i));
          }}
          onClick={() => lb.setOpen(true)}
          onKeyDown={(e) => lb.onKeyDown(e, pick)}
          className={cn(controlClass, 'min-h-10 cursor-pointer pr-9', !lb.open && selected?.leading && 'pl-10', !lb.open && 'caret-transparent')}
        />
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
      </div>
      {lb.open && (
        <OptionList
          id={listId}
          options={lb.filtered}
          active={lb.active}
          isSelected={(o) => (o.value === NONE ? value === null : o.value === value)}
          onPick={pick}
          onHover={lb.setActive}
          emptyText={emptyText}
        />
      )}
    </div>
  );
}

export interface MultiComboboxProps extends BaseProps {
  values: string[];
  onChange: (values: string[]) => void;
  /** Lets the user add a value that is not in the list (tags, email addresses) */
  creatable?: boolean;
  /** Validates or normalises a created value; return null to reject it */
  normaliseCreated?: (text: string) => string | null;
  createLabel?: (text: string) => string;
  /** Label for a selected value that is not in options (created values) */
  labelFor?: (value: string) => string;
}

/** Multi-select with removable chips; optionally creatable (tags, Cc addresses). */
export function MultiCombobox({
  options,
  values,
  onChange,
  placeholder = 'Add…',
  disabled,
  className,
  emptyText = 'No matches',
  creatable = false,
  normaliseCreated = (t) => t.trim() || null,
  createLabel = (t) => `Add “${t}”`,
  labelFor,
  onSearch,
  ...rest
}: MultiComboboxProps) {
  const a11y = useFieldControl(rest);
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');

  const created = creatable ? normaliseCreated(typed) : null;
  const extra = useMemo<ComboOption | null>(() => {
    if (!created) return null;
    const exists = options.some((o) => o.value.toLowerCase() === created.toLowerCase()) || values.includes(created);
    return exists ? null : { value: created, label: createLabel(created), leading: <Plus aria-hidden className="size-4 text-primary" /> };
  }, [created, options, values, createLabel]);

  const lb = useListbox(options, extra);
  const { setOpen, setText } = lb;
  const toggle = (o: ComboOption) => {
    onChange(values.includes(o.value) ? values.filter((v) => v !== o.value) : [...values, o.value]);
    setText('');
    setTyped('');
    onSearch?.('');
    inputRef.current?.focus();
  };
  const close = useCallback(() => {
    setOpen(false);
    setText('');
    setTyped('');
  }, [setOpen, setText]);
  useDismiss(lb.open, [wrapRef], close);

  const label = (v: string) => options.find((o) => o.value === v)?.label ?? labelFor?.(v) ?? v;

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !lb.text && values.length) {
      onChange(values.slice(0, -1));
      return;
    }
    if (creatable && (e.key === ',' || (e.key === 'Enter' && !lb.filtered.length)) && created) {
      e.preventDefault();
      if (!values.includes(created)) onChange([...values, created]);
      lb.setText('');
      setTyped('');
      return;
    }
    lb.onKeyDown(e, toggle);
  };

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <div
        onClick={() => inputRef.current?.focus()}
        className={cn(
          controlClass,
          'flex min-h-10 cursor-text flex-wrap items-center gap-1.5 py-1.5 pr-2 focus-within:border-primary focus-within:shadow-ring',
          disabled && 'pointer-events-none bg-subtle opacity-70',
        )}
      >
        {values.map((v) => (
          <span key={v} className="inline-flex max-w-full items-center gap-1 rounded bg-primary-50 py-0.5 pr-1 pl-2 text-[12px] font-semibold text-primary">
            <span className="truncate">{label(v)}</span>
            <button
              type="button"
              aria-label={`Remove ${label(v)}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange(values.filter((x) => x !== v));
              }}
              className="grid size-4 place-items-center rounded hover:bg-primary-100"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          {...a11y}
          aria-label={rest['aria-label']}
          role="combobox"
          aria-expanded={lb.open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={lb.open && lb.filtered[lb.active] ? `${listId}-${lb.active}` : undefined}
          autoComplete="off"
          disabled={disabled}
          value={lb.text}
          placeholder={values.length ? '' : placeholder}
          onChange={(e) => {
            lb.setText(e.target.value);
            setTyped(e.target.value);
            lb.setActive(0);
            lb.setOpen(true);
            onSearch?.(e.target.value);
          }}
          onFocus={() => lb.setOpen(true)}
          onBlur={() => {
            // Keep a typed address/tag instead of silently dropping it
            if (creatable && created && !values.includes(created)) onChange([...values, created]);
            setTyped('');
            lb.setText('');
          }}
          onKeyDown={onKeyDown}
          className="min-w-[80px] flex-1 bg-transparent py-0.5 text-[13.5px] outline-none placeholder:text-faint focus:shadow-none"
        />
      </div>
      {lb.open && (lb.filtered.length > 0 || !creatable) && (
        <OptionList
          id={listId}
          options={lb.filtered}
          active={lb.active}
          isSelected={(o) => values.includes(o.value)}
          onPick={toggle}
          onHover={lb.setActive}
          emptyText={emptyText}
        />
      )}
    </div>
  );
}
