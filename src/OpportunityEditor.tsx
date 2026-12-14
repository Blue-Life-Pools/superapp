import { useEffect, useState, type FormEvent } from 'react';
import { API_URL, apiFetch } from './api';
import { OpportunityNamePicker, OpportunityPropertyPicker } from './OpportunityPropertyPicker';
import { OpportunityClassification } from './OpportunityClassification';
import { WorkspaceIcon } from './WorkspaceIcon';
import type { AddSubcategory } from './OpportunityCategoryCatalog';
import { opportunityDurationLabel, currency, dateOnly, opportunityDraft, opportunityFields, opportunityHasInvoice, opportunityPayload, opportunityStatuses, opportunityText, type Opportunity, type OpportunityCategoryCatalog, type OpportunityField } from './opportunityFields';

const opportunityEditorFields = opportunityFields.filter(([field]) => field !== 'linkedPropertyName');
const requesterDepartments = ['Operations', 'Commercial', 'Health Department'];

export function AssignedTechnicianSelect({ label, value, onChange, disabled = false, showLabel = false, compact = false }: {
  label: string; value: string; onChange: (value: string) => void; disabled?: boolean; showLabel?: boolean; compact?: boolean;
}) {
  const [names, setNames] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void apiFetch(`${API_URL}/reports/people`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load active technicians.');
      const people = await response.json() as { name: string; role: string; active: boolean }[];
      if (!controller.signal.aborted) setNames(people.filter(person => person.role === 'TECHNICIAN' && person.active).map(person => person.name));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const selected = [...new Set(value.split(';').map(name => name.trim()).filter(Boolean))];
  const selectedKeys = new Set(selected.map(name => name.toLowerCase()));
  const available = [...new Set(names ?? [])].filter(name => !selectedKeys.has(name.toLowerCase()));
  const inlineAdd = compact && selected.length > 0 && available.length > 0;
  let placeholder = selected.length ? (inlineAdd ? 'Add' : 'Add another technician') : 'Select technician';
  if (failed) placeholder = 'Technicians unavailable';
  else if (names === null) placeholder = 'Loading technicians…';
  else if (!available.length) placeholder = names.length ? 'All active technicians assigned' : 'No active technicians';

  const assignments = selected.length > 0 && <div className="opportunity-category-list">
    {selected.map(name => <span key={name}>{name}<button type="button" aria-label={`Remove ${name}`} disabled={disabled}
      onClick={() => onChange(selected.filter(current => current !== name).join('; '))}>×</button></span>)}
  </div>;

  return <div className={`opportunity-technician-select${compact ? ' opportunity-technician-select-compact' : ''}`}>
    {compact && assignments}
    <label>
      {showLabel && <span>{label}</span>}
      <select className={inlineAdd ? 'opportunity-technician-add' : undefined} aria-label={label} value="" disabled={disabled || names === null || !available.length} onChange={event => {
        const name = event.target.value;
        if (name) onChange([...selected, name].join('; '));
      }}>
        <option value="" disabled>{placeholder}</option>
        {available.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>
    {!compact && assignments}
  </div>;
}

export function OpportunityEditor({ item, initialValues, viewOnly = false, canEditInvoice = true, properties, statuses, contractors, onAddContractor, catalog, catalogError, onRetryCatalog, onAddSubcategory, onClose, onSave, onEdit }: {
  item: Opportunity | null; viewOnly?: boolean; canEditInvoice?: boolean; properties: string[]; statuses: string[]; onClose: () => void;
  initialValues?: Partial<Opportunity>;
  contractors: string[]; onAddContractor: (name: string) => Promise<string>;
  catalog: OpportunityCategoryCatalog | null; catalogError: string; onRetryCatalog: () => void; onAddSubcategory?: AddSubcategory;
  onSave: (data: ReturnType<typeof opportunityPayload>, id?: string) => Promise<void>; onEdit?: () => void;
}) {
  const [initialDraft] = useState(() => opportunityDraft(item || initialValues || null));
  const [draft, setDraft] = useState(initialDraft);
  const [initialSubcategories] = useState(() => (item || initialValues)?.subcategories ?? []);
  const [subcategories, setSubcategories] = useState(initialSubcategories);
  const [addingSubcategory, setAddingSubcategory] = useState(false);
  const [addingContractor, setAddingContractor] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || viewOnly || addingSubcategory || addingContractor) return;
    if (!draft.propertyName.trim()) {
      setError('Select a property from the list.');
      return;
    }
    setBusy(true); setError('');
    try {
      const payload = opportunityPayload(draft);
      const changes = !item && canEditInvoice ? payload : Object.fromEntries(opportunityFields
        .filter(([field, , , group]) => field in payload && (canEditInvoice || group !== 'Invoice') && draft[field] !== initialDraft[field])
        .map(([field]) => [field, payload[field]]));
      if (item) delete changes.categories;
      if (subcategories.length !== initialSubcategories.length || subcategories.some((entry, index) => entry.id !== initialSubcategories[index]?.id)) {
        changes.subcategoryIds = subcategories.map(entry => entry.id);
      }
      if (Object.keys(changes).length) await onSave(changes, item?.id);
      onClose();
    }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  const statusOptions = [...new Set([...opportunityStatuses, ...statuses, ...(item?.status ? [item.status] : [])])];
  function duration(start: string, end: string, reversedMessage: string) {
    const value = start && end && end < start ? reversedMessage : opportunityDurationLabel(start, end);
    return <strong className={viewOnly ? undefined : 'opportunity-duration-value'} aria-live="polite">{value}</strong>;
  }
  function display(field: OpportunityField, kind: string) {
    if (!item) return '—';
    if (kind === 'money') return currency(item[field] as string | null);
    if (kind === 'date') return dateOnly(item[field] as string | null);
    if (field === 'inSkimmer') return item.inSkimmer === null ? '—' : item.inSkimmer ? 'Yes' : 'No';
    return opportunityText(item[field] as string | null) || '—';
  }
  return <div className="modal-backdrop"><section className="property-modal opportunity-editor" role="dialog" aria-modal="true" aria-labelledby="opportunity-editor-title">
    <header className="opportunities-dialog-heading"><div><span>OPPORTUNITIES</span><h2 id="opportunity-editor-title">{viewOnly ? 'Opportunity details' : item ? 'Edit opportunity' : 'New opportunity'}</h2>{item && <p>{item.propertyName}{item.estimateNumber ? ` · Estimate #${item.estimateNumber}` : ''}</p>}</div><button type="button" aria-label="Close opportunity" disabled={busy || addingSubcategory || addingContractor} onClick={onClose}><WorkspaceIcon name="close" /></button></header>
    <form onSubmit={(event) => void submit(event)}>
      <div className="opportunity-editor-content">{(['Estimate', 'Approval', 'Repair', 'Invoice'] as const).map((group) => <fieldset key={group}><legend>{group}</legend><div className={group === 'Estimate' ? 'opportunity-editor-fields opportunity-estimate-fields' : group === 'Approval' ? 'opportunity-editor-fields opportunity-approval-fields' : 'opportunity-editor-fields'}>{opportunityEditorFields.filter(([, , , section]) => section === group).map(([field, label, kind]) => field === 'categories' ? <OpportunityClassification key={field} catalog={catalog} selected={subcategories} legacyLabels={(item || initialValues)?.categories ?? []} viewOnly={viewOnly} onChange={setSubcategories} onAddSubcategory={onAddSubcategory} onPendingChange={setAddingSubcategory} /> : field === 'propertyName' && !viewOnly ? <OpportunityPropertyPicker key={field} properties={properties} value={draft.propertyName} onSelect={name => setDraft(current => name === current.propertyName ? current : { ...current, propertyName: name, linkedPropertyName: name })} /> : field === 'contractor' && !viewOnly ? <OpportunityNamePicker key={field} names={contractors} value={draft.contractor} onSelect={name => setDraft(current => ({ ...current, contractor: name }))} onAdd={onAddContractor} onPendingChange={setAddingContractor} label={label} optionsLabel="Contractors" buttonLabel="Show contractors" placeholder="Search or add a contractor" /> : field === 'assignedTechnician' && !viewOnly ? <AssignedTechnicianSelect key={field} label={label} value={draft[field]} showLabel onChange={value => setDraft(current => ({ ...current, assignedTechnician: value }))} /> : <label key={field} className={kind === 'long' ? 'opportunity-field-wide' : ''}><span>{label}</span>{field === 'approvalTime' ? duration(draft.creationDate, draft.approvalDate, 'Approval date is before the created date.') : field === 'repairTime' ? duration(draft.approvalDate, draft.actualRepairDate, 'Actual repair date is before the approval date.') : field === 'invoiceTime' ? duration(draft.actualRepairDate, draft.invoiceDate, 'Invoice date is before the actual repair date.') : viewOnly || (group === "Invoice" && !canEditInvoice) ? <strong>{display(field, kind)}</strong> : field === 'requestedBy' ? <select aria-label={label} value={draft.requestedBy} onChange={event => setDraft({ ...draft, requestedBy: event.target.value })}><option value="">Not recorded</option>{requesterDepartments.map(department => <option key={department}>{department}</option>)}</select> : kind === 'long' ? <textarea aria-label={label} rows={3} value={draft[field]} onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} /> : kind === 'status' ? <select aria-label={label} disabled={opportunityHasInvoice(draft)} value={opportunityHasInvoice(draft) ? 'Converted' : draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}><option value="">Not recorded</option>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select> : kind === 'boolean' ? <select aria-label={label} value={draft.inSkimmer} onChange={(event) => setDraft({ ...draft, inSkimmer: event.target.value })}><option value="">Not recorded</option><option value="true">Yes</option><option value="false">No</option></select> : <input aria-label={label} type={kind === 'date' ? 'date' : kind === 'money' ? 'number' : 'text'} step={kind === 'money' ? '0.01' : undefined} maxLength={field === 'purchaseOrder' ? 120 : field === 'approvedBy' ? 500 : undefined} placeholder={field === 'approvedBy' ? 'name@example.com' : undefined} value={draft[field]} onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />}</label>)}</div></fieldset>)}
        {item && <p className="opportunity-source-note">Source: {item.source === 'CSV' ? 'CSV import' : item.source === 'MICROSOFT_365' ? 'Microsoft 365 email' : item.source === 'POWER_AUTOMATE' ? 'Legacy import' : 'Manual entry'}{item.sourceMailbox ? ` · ${item.sourceMailbox}` : ''}</p>}
      </div>
      {!viewOnly && catalogError && <p className="opportunities-message opportunities-error" role="alert">{catalogError}<button type="button" onClick={onRetryCatalog}>Retry</button></p>}{error && <p className="opportunities-message" role="alert">{error}</p>}
      <footer className="opportunities-dialog-actions"><button type="button" className="opportunities-button opportunities-button-secondary" disabled={busy || addingSubcategory || addingContractor} onClick={onClose}>{viewOnly ? 'Close' : 'Cancel'}</button>{viewOnly ? onEdit && <button type="button" className="opportunities-button opportunities-button-primary" onClick={onEdit}><WorkspaceIcon name="edit" />Edit opportunity</button> : <button type="submit" className="opportunities-button opportunities-button-primary" disabled={busy || addingSubcategory || addingContractor}>{busy ? 'Saving…' : 'Save opportunity'}</button>}</footer>
    </form>
  </section></div>;
}
