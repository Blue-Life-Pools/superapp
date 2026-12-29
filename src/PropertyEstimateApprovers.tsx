import { useEffect, useRef, useState, type FormEvent } from 'react';
import { API_URL, apiFetch } from './api';
import { estimateRecipients, estimateSourceLabel, type EstimateDirectoryEntry, type EstimatePropertyContact } from './estimateRecipients';
import { WorkspaceIcon } from './WorkspaceIcon';
import { PropertyEditTarget } from './PropertyEditTarget';
import './PropertyEstimateApprovers.css';

type RecipientDraft = { id: number; email: string; name: string };
type Draft = { recipients: RecipientDraft[]; comment: string };

export function PropertyEstimateApprovers({ propertyId, contacts, source, canEdit, editDisabled, inlineEdit, onSaved, className = '' }: {
  propertyId: string;
  contacts: EstimatePropertyContact[];
  source: 'HOME' | 'COMMERCIAL';
  canEdit: boolean;
  editDisabled?: boolean;
  inlineEdit?: boolean;
  onSaved?: () => void;
  className?: string;
}) {
  const [directory, setDirectory] = useState<EstimateDirectoryEntry | null>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [needsReload, setNeedsReload] = useState(false);
  const [saved, setSaved] = useState(false);
  const nextRow = useRef(0);
  const url = `${API_URL}/properties/${encodeURIComponent(propertyId)}/estimate-approvers`;
  const { recipients, comment } = estimateRecipients(directory, contacts);

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load estimate approvers.');
      const body = await response.json();
      if (!controller.signal.aborted) setDirectory(body.directory ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load estimate approvers.');
    });
    return () => controller.abort();
  }, [url, reload]);

  function loadAgain() {
    setDraft(null);
    setDirectory(undefined);
    setError('');
    setNeedsReload(false);
    setReload(value => value + 1);
  }

  function startEdit() {
    setSaved(false);
    setError('');
    setDraft({
      recipients: recipients.map(({ email, name }) => ({ id: nextRow.current++, email, name })),
      comment,
    });
  }

  function editRecipient(id: number, field: 'email' | 'name', value: string) {
    setDraft(current => current && {
      ...current,
      recipients: current.recipients.map(row => row.id === id ? { ...row, [field]: value } : row),
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving || needsReload) return;
    setSaving(true);
    setError('');
    try {
      const response = await apiFetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          recipients: draft.recipients.map(({ email, name }) => ({ email: email.trim(), name: name.trim() })),
          comment: draft.comment,
          expectedUpdatedAt: directory?.updatedAt ?? null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setNeedsReload(response.status === 409);
        throw new Error(typeof body?.message === 'string' ? body.message : 'Could not save estimate approvers.');
      }
      setDirectory(body);
      setDraft(null);
      setSaved(true);
      onSaved?.();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const inlineAction = inlineEdit && canEdit && !editDisabled && directory !== undefined && !draft ? startEdit : undefined;
  return <section className={`property-estimate-approvers ${className}`} aria-label="Estimate Approvers">
    <div className="property-estimate-approver-heading">
      <h2><WorkspaceIcon name="mail" /><PropertyEditTarget label="estimate approvers" onEdit={inlineAction}>Estimate Approvers</PropertyEditTarget></h2>
      {canEdit && directory !== undefined && !draft && !inlineEdit &&
        <button type="button" className="secondary-button" onClick={startEdit}>Edit approvers</button>}
    </div>
    {directory === undefined && !error && <p role="status">Loading estimate approvers…</p>}
    {error && <div className="property-estimate-approver-error" role="alert">
      <span>{error}</span>
      {(directory === undefined || needsReload) && <button type="button" className="secondary-button" onClick={loadAgain}>Reload</button>}
    </div>}
    {saved && <p role="status">Estimate approvers saved.</p>}
    {draft ? <form onSubmit={save} className="property-estimate-approver-form">
      {draft.recipients.map(({ id, email, name }, index) => <div className="property-estimate-approver-fields" key={id}>
        <label>Name<input aria-label={`Approver name ${index + 1}`} maxLength={200} value={name} onChange={event => editRecipient(id, 'name', event.target.value)} /></label>
        <label>Email<input aria-label={`Approver email ${index + 1}`} type="email" required value={email} onChange={event => editRecipient(id, 'email', event.target.value)} /></label>
        <button type="button" className="secondary-button property-estimate-approver-remove" aria-label={`Remove approver ${index + 1}`} disabled={saving}
          onClick={() => setDraft(current => current && { ...current, recipients: current.recipients.filter(row => row.id !== id) })}><WorkspaceIcon name="trash" /></button>
      </div>)}
      <button type="button" className="secondary-button property-estimate-approver-add" disabled={saving || draft.recipients.length >= 100} onClick={() => {
        const id = nextRow.current++;
        setDraft(current => current && { ...current, recipients: [...current.recipients, { id, email: '', name: '' }] });
      }}><WorkspaceIcon name="plus" />Add email</button>
      <label>Comentario<textarea rows={2} maxLength={5000} value={draft.comment} onChange={event => setDraft({ ...draft, comment: event.target.value })} /></label>
      <div className="property-estimate-approver-actions">
        <button type="button" className="secondary-button" disabled={saving} onClick={() => {
          if (needsReload) loadAgain();
          else { setDraft(null); setError(''); }
        }}>Cancel</button>
        <button type="submit" className="primary-button" disabled={saving || needsReload}>{saving ? 'Saving…' : 'Save approvers'}</button>
      </div>
    </form> : directory !== undefined && <>
      {recipients.length ? <ul className="property-estimate-approver-list">
        {recipients.map(recipient => <li key={recipient.email}>
          <div>{recipient.name && <strong><PropertyEditTarget label={recipient.name} onEdit={inlineAction}>{recipient.name}</PropertyEditTarget></strong>}
            <span><PropertyEditTarget label={recipient.email} onEdit={inlineAction}>{recipient.email}</PropertyEditTarget></span></div>
          {recipient.source && <small>{estimateSourceLabel[recipient.source]}</small>}
        </li>)}
      </ul> : <p>No estimate approvers on file.</p>}
      {comment && <p className="property-estimate-approver-comment"><strong>Comentario</strong><span><PropertyEditTarget label="approver comment" onEdit={inlineAction}>{comment}</PropertyEditTarget></span></p>}
    </>}
  </section>;
}
