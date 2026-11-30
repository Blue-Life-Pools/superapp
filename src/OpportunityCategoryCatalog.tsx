import { useState, type FormEvent } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';
import type { OpportunityCategoryCatalog as Catalog, OpportunitySubcategory } from './opportunityFields';

export type AddSubcategory = (categoryId: string, name: string) => Promise<OpportunitySubcategory>;

export function OpportunityCategoryCatalog({ catalog, loadError, onRetry, onAddCategory, onAddSubcategory, onClose }: {
  catalog: Catalog | null;
  loadError: string;
  onRetry: () => void;
  onAddCategory: (name: string) => Promise<void>;
  onAddSubcategory: AddSubcategory;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent, action: () => Promise<unknown>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="modal-backdrop"><section className="property-modal opportunity-editor opportunity-catalog" role="dialog" aria-modal="true" aria-labelledby="opportunity-catalog-title">
    <header className="opportunities-dialog-heading">
      <h2 id="opportunity-catalog-title">Category catalog</h2>
      <button type="button" aria-label="Close category catalog" disabled={busy} onClick={onClose}><WorkspaceIcon name="close" /></button>
    </header>
    <div className="opportunity-catalog-content">
      {loadError && <p className="opportunities-message opportunities-error" role="alert">{loadError}<button type="button" onClick={onRetry}>Retry</button></p>}
      {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
      <form className="opportunity-catalog-form" onSubmit={event => void save(event, async () => {
        await onAddCategory(name.trim());
        setName('');
      })}>
        <label>Category name<input maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
        <button type="submit" className="opportunities-button opportunities-button-primary" disabled={busy || !catalog || !name.trim()}>Add category</button>
      </form>
      {!!catalog?.length && <form className="opportunity-catalog-form" onSubmit={event => void save(event, async () => {
        await onAddSubcategory(categoryId, subcategory.trim());
        setSubcategory('');
      })}>
        <label>Category<select aria-label="Category" value={categoryId} onChange={event => setCategoryId(event.target.value)}>
          <option value="">Select category</option>
          {catalog.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>
        <label>Subcategory name<input maxLength={120} value={subcategory} onChange={event => setSubcategory(event.target.value)} /></label>
        <button type="submit" className="opportunities-button opportunities-button-secondary" disabled={busy || !categoryId || !subcategory.trim()}>Add subcategory</button>
      </form>}
      {catalog?.length ? <div className="opportunity-catalog-list">{catalog.map(category => <details key={category.id}>
        <summary>{category.name} <small>{category.subcategories.length}</small></summary>
        {category.subcategories.length ? <ul>{category.subcategories.map(entry => <li key={entry.id}>{entry.name}</li>)}</ul> : <p>No subcategories yet.</p>}
      </details>)}</div> : catalog && <p className="opportunity-catalog-empty">No categories yet.</p>}
      {!catalog && !loadError && <p role="status">Loading category catalog…</p>}
    </div>
  </section></div>;
}
