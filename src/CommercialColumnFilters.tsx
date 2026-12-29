import { useEffect, useId, useRef, useState } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';
import './CommercialColumnFilters.css';

export const commercialColumns = {
  property: 'Property',
  sku: 'SKU',
  city: 'City',
  type: 'Type',
  segment: 'Segment',
  management: 'Management',
  status: 'Status',
  proposals: 'Proposals',
} as const;

export type CommercialColumn = keyof typeof commercialColumns;
export type CommercialColumnValues = Record<CommercialColumn, string>;
export type CommercialFilters = Partial<Record<CommercialColumn, ReadonlySet<string>>>;

export const commercialColumnKeys = Object.keys(commercialColumns) as CommercialColumn[];

function valueKey(value: string) {
  return value.trim().toLowerCase();
}

export function matchesCommercialColumns(values: CommercialColumnValues, filters: CommercialFilters, except?: CommercialColumn) {
  return commercialColumnKeys.every(column =>
    column === except || (filters[column]?.has(valueKey(values[column])) ?? true));
}

export function commercialColumnOptions(rows: CommercialColumnValues[], column: CommercialColumn, filters: CommercialFilters = {}) {
  const options = new Map<string, string>();
  for (const values of rows) {
    if (!matchesCommercialColumns(values, filters, column)) continue;
    const value = values[column].trim();
    const key = valueKey(value);
    if (!options.has(key)) options.set(key, value || '(Blanks)');
  }
  return options;
}

const optionOrder = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });

function searchKey(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function CommercialColumnFilter({ column, rows, filters, onChange }: {
  column: CommercialColumn;
  rows: CommercialColumnValues[];
  filters: CommercialFilters;
  onChange: (values: ReadonlySet<string> | undefined) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const selectAll = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Set<string>>(() => new Set());
  const label = commercialColumns[column];
  const applied = filters[column];
  const allOptions = open ? commercialColumnOptions(rows, column) : new Map<string, string>();
  const relevantOptions = open ? commercialColumnOptions(rows, column, filters) : new Map<string, string>();
  for (const key of applied ?? []) {
    if (open && !relevantOptions.has(key)) relevantOptions.set(key, allOptions.get(key) ?? (key || '(Blanks)'));
  }
  const visibleOptions = [...relevantOptions]
    .filter(([, value]) => searchKey(value).includes(searchKey(query)))
    .sort(([, left], [, right]) => optionOrder.compare(left, right));
  const selectedCount = visibleOptions.filter(([key]) => draft.has(key)).length;
  const allVisibleSelected = visibleOptions.length > 0 && selectedCount === visibleOptions.length;

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = selectedCount > 0 && !allVisibleSelected;
  }, [selectedCount, allVisibleSelected]);

  useEffect(() => {
    if (!open || !menu.current || !trigger.current) return;
    const popup = menu.current;
    const button = trigger.current;
    const position = () => {
      const rect = button.getBoundingClientRect();
      const viewport = document.documentElement;
      if (rect.bottom < 0 || rect.top > viewport.clientHeight || rect.right < 0 || rect.left > viewport.clientWidth) {
        popup.hidePopover();
        return;
      }
      const width = Math.min(290, viewport.clientWidth - 16);
      const spaceBelow = viewport.clientHeight - rect.bottom - 14;
      const spaceAbove = rect.top - 14;
      const above = spaceBelow < 240 && spaceAbove > spaceBelow;
      popup.style.width = `${width}px`;
      popup.style.left = `${Math.max(8, Math.min(rect.left, viewport.clientWidth - width - 8))}px`;
      popup.style.top = above ? 'auto' : `${rect.bottom + 6}px`;
      popup.style.bottom = above ? `${viewport.clientHeight - rect.top + 6}px` : 'auto';
      popup.style.maxHeight = `${Math.max(120, Math.min(360, above ? spaceAbove : spaceBelow))}px`;
    };
    position();
    search.current?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  function toggleValues(keys: string[], checked: boolean) {
    setDraft(current => {
      const next = new Set(current);
      for (const key of keys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  function finish(values: ReadonlySet<string> | undefined) {
    onChange(values);
    menu.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }

  return <th scope="col">
    <button ref={trigger} type="button" className="commercial-column-trigger" popoverTarget={id}
      aria-label={`Filter ${label}${applied ? ' (active)' : ''}`} title={`Filter ${label}`}
      data-filter-active={applied ? 'true' : undefined}>
      {label}<WorkspaceIcon name="filter" />
    </button>
    <div ref={menu} id={id} popover="auto" className="commercial-column-menu" role="dialog" aria-labelledby={`${id}-title`}
      onBeforeToggle={event => {
        if (event.newState !== 'open') return;
        setQuery('');
        setDraft(new Set(applied ?? commercialColumnOptions(rows, column).keys()));
      }}
      onToggle={event => setOpen(event.newState === 'open')}>
      <form onSubmit={event => {
        event.preventDefault();
        finish(draft.size >= allOptions.size && [...allOptions.keys()].every(key => draft.has(key)) ? undefined : draft);
      }}>
        <strong id={`${id}-title`}>Filter {label}</strong>
        <input ref={search} type="search" placeholder="Search values" aria-label={`Search ${label} values`}
          value={query} onChange={event => setQuery(event.target.value)} />
        {visibleOptions.length > 0 && <label className="commercial-column-select-all">
          <input ref={selectAll} type="checkbox" checked={allVisibleSelected}
            onChange={event => toggleValues(visibleOptions.map(([key]) => key), event.target.checked)} />
          {query.trim() ? 'Select all results' : 'Select all'}
        </label>}
        <div className="commercial-column-options">
          {visibleOptions.map(([key, value]) => <label key={key}>
            <input type="checkbox" checked={draft.has(key)} onChange={event => toggleValues([key], event.target.checked)} />
            <span>{value}</span>
          </label>)}
          {visibleOptions.length === 0 && <span role="status">No values found.</span>}
        </div>
        <div className="commercial-column-actions">
          <button type="button" onClick={() => finish(undefined)} disabled={!applied}>Clear filter</button>
          <button type="submit" className="commercial-column-apply">Apply</button>
        </div>
      </form>
    </div>
  </th>;
}
