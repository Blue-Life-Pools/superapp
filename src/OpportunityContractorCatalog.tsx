import { useState, type FormEvent } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';

export function OpportunityContractorCatalog({ contractors, loading, onAdd, onClose }: {
  contractors: string[];
  loading: boolean;
  onAdd: (name: string) => Promise<string>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const saved = await onAdd(name.trim());
      setName('');
      setMessage(`${saved} is available in the contractor list.`);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="modal-backdrop"><section className="property-modal opportunity-editor opportunity-catalog" role="dialog" aria-modal="true" aria-labelledby="opportunity-contractor-catalog-title">
    <header className="opportunities-dialog-heading">
      <h2 id="opportunity-contractor-catalog-title">Contractor catalog</h2>
      <button type="button" aria-label="Close contractor catalog" disabled={busy} onClick={onClose}><WorkspaceIcon name="close" /></button>
    </header>
    <div className="opportunity-catalog-content">
      <form className="opportunity-catalog-form" onSubmit={save}>
        <label>Contractor name<input maxLength={300} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>
        <button type="submit" className="opportunities-button opportunities-button-primary" disabled={busy || !name.trim()}>Add contractor</button>
      </form>
      {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
      {message && <p className="opportunities-message" role="status">{message}</p>}
      {contractors.length ? <ul className="opportunity-contractor-catalog-list" aria-label="Contractors">
        {contractors.map(contractor => <li key={contractor}>{contractor}</li>)}
      </ul> : <p className="opportunity-catalog-empty" role="status">{loading ? 'Loading contractors…' : 'No contractors yet.'}</p>}
    </div>
  </section></div>;
}
