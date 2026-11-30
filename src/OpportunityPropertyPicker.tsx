import { useEffect, useId, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent } from 'react';
import { SearchField } from './SearchField';
import { WorkspaceIcon } from './WorkspaceIcon';

const searchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function OpportunityPropertyPicker({ properties, value, onSelect, onSearch, selectedProperty }: {
  properties: string[]; value: string; onSelect: (name: string) => void;
  onSearch?: (value: string) => void; selectedProperty?: string;
}) {
  return <OpportunityNamePicker names={properties} value={value} onSelect={onSelect} onSearch={onSearch} selectedName={selectedProperty}
    label="Property *" optionsLabel={onSearch ? 'Properties' : 'Active properties'} placeholder="Search properties" buttonLabel="Show properties" required />;
}

export function OpportunityNamePicker({ names, value, onSelect, onSearch, selectedName, label, optionsLabel, placeholder, buttonLabel, required, onAdd, onPendingChange }: {
  names: string[]; value: string; onSelect: (name: string) => void;
  label: string; optionsLabel: string; placeholder: string; buttonLabel: string; required?: boolean;
  onSearch?: (value: string) => void; selectedName?: string;
  onAdd?: (name: string) => Promise<string>; onPendingChange?: (pending: boolean) => void;
}) {
  const id = useId();
  const listId = id + '-options';
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const term = searchKey(query ?? (onSearch && !selectedName ? value : ''));
  const matches = term ? names.filter(name => searchKey(name).includes(term)) : names;
  const newName = query?.trim().replace(/\s+/g, ' ') ?? '';
  const exactName = newName && names.find(name => name.trim().replace(/\s+/g, ' ').toLowerCase() === newName.toLowerCase());
  const choices = [
    ...(onAdd && !term && value ? [{ key: 'clear', name: '', label: 'Not recorded' }] : []),
    ...matches.map(name => ({ key: 'option-' + name, name, label: name })),
    ...(onAdd && newName && !exactName ? [{ key: 'add', name: newName, label: `Add “${newName}”` }] : []),
  ];

  function close() {
    setOpen(false);
    setQuery(null);
    setActive(-1);
  }

  function choose(name: string) {
    onSelect(name);
    setError('');
    close();
  }

  async function chooseOption(choice: typeof choices[number]) {
    if (adding) return;
    if (choice.key !== 'add' || !onAdd) { choose(choice.name); return; }
    setAdding(true);
    setError('');
    onPendingChange?.(true);
    try { choose(await onAdd(choice.name)); }
    catch (failure) { setError((failure as Error).message); }
    finally { setAdding(false); onPendingChange?.(false); }
  }

  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(current => choices.length ? (current < 0 ? (step === 1 ? 0 : choices.length - 1) : Math.max(0, Math.min(choices.length - 1, current + step))) : -1);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const choice = choices[active] ?? (onAdd
        ? choices.find(option => exactName ? option.name === exactName : option.key === (query === '' ? 'clear' : 'add'))
        : query && choices.length === 1 ? choices[0] : undefined);
      if (choice) void chooseOption(choice);
      else if (onSearch) close();
    }
  }

  const inputProps: ComponentPropsWithRef<'input'> = {
    id, ref: input, role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': open,
    'aria-controls': open ? listId : undefined,
    'aria-activedescendant': open && choices[active] ? listId + '-' + active : undefined,
    autoComplete: 'off', value: query ?? value,
    readOnly: adding, maxLength: onAdd ? 300 : undefined,
    onFocus: event => { setOpen(true); if (!onSearch || selectedName) event.currentTarget.select(); },
    onClick: () => setOpen(true), onBlur: close, onKeyDown,
    onChange: event => {
      if (onSearch) onSearch(event.target.value);
      else setQuery(event.target.value);
      setOpen(true);
      setActive(-1);
      setError('');
    },
  };
  return <div className={`opportunity-property-picker${onSearch ? ' opportunities-table-search' : ''}`}>
    {!onSearch && <label htmlFor={id}><span>{label}</span></label>}
    <div className="opportunity-property-picker-control">
      {onSearch
        ? <SearchField {...inputProps} aria-label="Search opportunities and properties" placeholder="Search property, estimate or opportunity…" />
        : <input {...inputProps} aria-required={required || undefined} placeholder={placeholder} />}
      <button type="button" aria-label={buttonLabel} tabIndex={-1} onMouseDown={event => event.preventDefault()}
        onClick={() => {
          if (open) close();
          else { input.current?.focus(); input.current?.select(); setOpen(true); }
        }}><WorkspaceIcon name="chevron-right" /></button>
      {open && <div className="opportunity-property-picker-menu">
        {onSearch && <span className="opportunities-search-directory-label">Properties</span>}
        <ul id={listId} ref={list} role="listbox" aria-label={optionsLabel} aria-busy={adding || undefined}>
          {choices.map((choice, index) => <li id={listId + '-' + index} key={choice.key} role="option" aria-selected={choice.key !== 'add' && choice.name === (onSearch ? selectedName : value)}
            aria-disabled={adding || undefined} className={active === index ? 'is-highlighted' : undefined}
            onMouseDown={event => event.preventDefault()} onClick={() => void chooseOption(choice)}>{choice.label}</li>)}
        </ul>
        {!choices.length && <span role="status">{onAdd ? 'No contractors yet.' : 'No matching properties.'}</span>}
      </div>}
    </div>
    {error && <small role="alert">{error}</small>}
  </div>;
}
