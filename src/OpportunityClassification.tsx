import { useId, useState } from 'react';
import { SearchField } from './SearchField';
import type { AddSubcategory } from './OpportunityCategoryCatalog';
import type { OpportunityCategoryCatalog, OpportunitySubcategory } from './opportunityFields';

const searchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function OpportunityClassification({ catalog, selected, legacyLabels, viewOnly, onChange, onAddSubcategory, onPendingChange }: {
  catalog: OpportunityCategoryCatalog | null;
  selected: OpportunitySubcategory[];
  legacyLabels: string[];
  viewOnly: boolean;
  onChange: (entries: OpportunitySubcategory[]) => void;
  onAddSubcategory?: AddSubcategory;
  onPendingChange: (pending: boolean) => void;
}) {
  const optionsId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const search = searchKey(query);
  const matches = (catalog ?? []).flatMap(({ id, name, subcategories }) =>
    subcategories.map(entry => ({ ...entry, category: { id, name } })))
    .filter(entry => !selected.some(current => current.id === entry.id)
      && (searchKey(entry.name).includes(search) || searchKey(entry.category.name).includes(search)));
  const categories = [...new Map(selected.map(entry => [entry.category.id, entry.category.name])).values()];

  function select(entry: OpportunitySubcategory) {
    onChange([...selected, entry]);
    setQuery('');
    setOpen(false);
    setError('');
  }

  async function addSubcategory() {
    if (!onAddSubcategory || !categoryId || !query.trim() || adding) return;
    setAdding(true);
    onPendingChange(true);
    setError('');
    try { select(await onAddSubcategory(categoryId, query.trim())); }
    catch (failure) { setError((failure as Error).message); }
    finally { setAdding(false); onPendingChange(false); }
  }

  return <div className="opportunity-classification">
    <div>
      <span>Categories</span>
      <div className="opportunity-category-list">{categories.length ? categories.map(name => <span key={name}>{name}</span>) : <small>—</small>}</div>
    </div>
    <div>
      <span>Subcategories</span>
      {viewOnly ? (!selected.length && <small>—</small>) : <div className="opportunity-subcategory-search" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <SearchField aria-label="Search subcategories" aria-controls={open ? optionsId : undefined} autoComplete="off"
          placeholder="Search subcategories…" value={query} maxLength={120} disabled={!catalog || adding}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={event => { setQuery(event.target.value); setOpen(true); setError(''); }}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); if (open && matches.length === 1) select(matches[0]); }
            if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
          }} />
        {open && <div id={optionsId} className="opportunity-subcategory-menu">
          {matches.length ? <ul>{matches.map(entry => <li key={entry.id}>
            <button type="button" disabled={adding} onMouseDown={event => event.preventDefault()} onClick={() => select(entry)}>{entry.name}<small>{entry.category.name}</small></button>
          </li>)}</ul> : <p>{catalog?.length ? 'No matching subcategories.' : 'Add a category in the catalog first.'}</p>}
          {onAddSubcategory && !!catalog?.length && search && !matches.some(entry => searchKey(entry.name) === search) && <div className="opportunity-catalog-form">
            <label>Category for new subcategory<select aria-label="Category for new subcategory" disabled={adding} value={categoryId} onChange={event => setCategoryId(event.target.value)}>
              <option value="">Select category</option>
              {catalog.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select></label>
            <button type="button" className="opportunities-button opportunities-button-secondary" disabled={adding || !categoryId} onClick={() => void addSubcategory()}>Add subcategory</button>
          </div>}
        </div>}
        {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
      </div>}
      {!!selected.length && <div className="opportunity-category-list">{selected.map(entry => <span key={entry.id} title={entry.category.name}>
        {entry.name}{!viewOnly && <button type="button" disabled={adding} aria-label={`Remove ${entry.name} from ${entry.category.name}`} onClick={() => onChange(selected.filter(current => current.id !== entry.id))}>×</button>}
      </span>)}</div>}
    </div>
    {!!legacyLabels.length && <div className="opportunity-field-wide"><span>Existing labels</span><div className="opportunity-category-list">{legacyLabels.map(label => <span key={label}>{label}</span>)}</div></div>}
  </div>;
}
