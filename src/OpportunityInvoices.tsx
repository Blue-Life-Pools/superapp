import { Fragment, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { currency, dateOnly, opportunityHasInvoice, opportunityText, type Opportunity } from './opportunityFields';
import { AssignedTechnicianSelect } from './OpportunityEditor';
import { WorkspaceIcon } from './WorkspaceIcon';
import { SearchField } from './SearchField';

type InvoiceCandidate = Pick<Opportunity, 'id' | 'propertyName' | 'name' | 'estimateNumber' | 'estimateAmount' | 'actualRepairDate' | 'invoiceDate' | 'invoiceAmount'>;
type OpportunityRequest = <T>(path: string, init?: RequestInit) => Promise<T>;
type InvoiceProps = { request: OpportunityRequest; canRecord: boolean; onRecorded?: () => void };
type RecordedInvoiceProps = InvoiceProps & { canEditWork: boolean; properties: string[] };
type RecordedInvoice = Pick<Opportunity, 'id' | 'propertyName' | 'estimateNumber' | 'name' | 'status'
  | 'creationDate' | 'approvalDate' | 'actualRepairDate' | 'assignedTechnician' | 'estimateAmount'
  | 'invoiceNumber' | 'invoiceAmount' | 'invoiceDate'>;
type RecordedInvoicesResult = { items: RecordedInvoice[]; total: number; page: number; limit: number };
const recordedColumns = [
  ['propertyName', 'Client', 'text', 500],
  ['estimateNumber', 'Estimate number', 'text', 100],
  ['name', 'Opportunity name', 'description', 30000],
  ['status', 'Status', 'status', 0],
  ['creationDate', 'Creation date', 'date', 0],
  ['approvalDate', 'Approval date', 'date', 0],
  ['actualRepairDate', 'Repair date', 'date', 0],
  ['assignedTechnician', 'Assigned technician', 'technician', 300],
  ['estimateAmount', 'Estimate amount', 'money', 40],
  ['invoiceNumber', 'Invoice number', 'text', 100],
  ['invoiceAmount', 'Invoice amount', 'money', 40],
  ['invoiceDate', 'Invoice date', 'date', 0],
] as const;
const billingFields = ['invoiceNumber', 'invoiceAmount', 'invoiceDate'];
type RecordedField = Exclude<keyof RecordedInvoice, 'id'>;
type InvoiceDraft = Record<RecordedField, string>;

function invoiceDraft(item: RecordedInvoice): InvoiceDraft {
  return Object.fromEntries(recordedColumns.map(([field, , kind]) => [
    field, kind === 'date' ? item[field]?.slice(0, 10) ?? '' : kind === 'description' ? opportunityText(item[field]) : String(item[field] ?? ''),
  ])) as InvoiceDraft;
}

export function OpportunityInvoices(props: RecordedInvoiceProps) {
  const [recorded, setRecorded] = useState(false);
  return <>
    <div className="opportunities-invoice-tabs" role="group" aria-label="Invoice views">
      <button type="button" aria-pressed={!recorded} onClick={() => setRecorded(false)}>Ready to invoice</button>
      <button type="button" aria-pressed={recorded} onClick={() => setRecorded(true)}>Recorded invoices</button>
    </div>
    {recorded ? <RecordedInvoices {...props} /> : <PendingInvoices {...props} />}
  </>;
}

function RecordedInvoices({ request, canRecord, canEditWork, properties, onRecorded }: RecordedInvoiceProps) {
  const [data, setData] = useState<RecordedInvoicesResult>({ items: [], total: 0, page: 1, limit: 25 });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<{ item: RecordedInvoice; values: InvoiceDraft } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [message, setMessage] = useState('');
  const rowRef = useRef<HTMLTableRowElement>(null);
  const propertyListId = useId();
  const editingId = edit?.item.id;

  useEffect(() => {
    if (editingId) rowRef.current?.querySelector('input')?.focus();
  }, [editingId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), search: search.trim() });
    const timer = window.setTimeout(() => {
      void request<RecordedInvoicesResult>(`/recorded-invoices?${params}`, { signal: controller.signal })
        .then(result => { if (!controller.signal.aborted) setData(result); })
        .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [request, search, page, version]);

  function closeEdit() {
    const row = rowRef.current;
    setEdit(null);
    setSaveError('');
    window.requestAnimationFrame(() => row?.querySelector<HTMLButtonElement>('button[data-start-invoice-edit]')?.focus({ preventScroll: true }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRecord || !edit || saving) return;
    const previous = invoiceDraft(edit.item);
    const changes = Object.fromEntries(recordedColumns.flatMap(([field]) => {
      const value = edit.values[field].trim();
      return value === previous[field].trim() ? [] : [[field, value || null]];
    }));
    if (!Object.keys(changes).length) {
      closeEdit();
      return;
    }
    if (!opportunityHasInvoice(edit.values)) {
      setSaveError('Keep at least one invoice field filled in.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const saved = await request<RecordedInvoice>(`/${encodeURIComponent(edit.item.id)}/recorded-invoice`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
      });
      setData(current => ({ ...current, items: current.items.map(item => item.id === saved.id ? saved : item) }));
      setVersion(value => value + 1);
      closeEdit();
      setMessage(`Changes saved for ${saved.propertyName}.`);
      onRecorded?.();
    } catch (failure) {
      setSaveError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(item: RecordedInvoice) {
    setMessage('');
    setEdit({ item, values: invoiceDraft(item) });
  }

  return <section className="opportunities-table-section" aria-labelledby="recorded-invoices-title">
    <div className="opportunities-table-heading">
      <div><h2 id="recorded-invoices-title">Recorded invoices</h2>{!loading && !error && <span>{data.total.toLocaleString()} recorded</span>}</div>
      <div className="opportunities-table-tools opportunities-invoice-search">
        <SearchField aria-label="Search recorded invoices" placeholder="Search property, estimate or invoice…" value={search}
          disabled={Boolean(edit)} onChange={event => { setSearch(event.target.value); setPage(1); }} />
        <button type="button" className="opportunities-icon-action" aria-label="Refresh recorded invoices" disabled={loading || Boolean(edit)}
          onClick={() => setVersion(value => value + 1)}><WorkspaceIcon name="refresh" /></button>
      </div>
    </div>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
    {saveError && <p className="opportunities-message opportunities-error" role="alert">{saveError}</p>}
    {message && <p className="opportunities-message" role="status">{message}</p>}
    <form onSubmit={event => void save(event)} onKeyDown={event => {
      if (event.key !== 'Escape' || !edit || saving || event.defaultPrevented) return;
      event.preventDefault();
      closeEdit();
    }}>
    {canEditWork && <datalist id={propertyListId}>{properties.map(name => <option key={name} value={name} />)}</datalist>}
    <div className="opportunities-table-wrap" role="region" aria-label="Recorded invoices" tabIndex={0} aria-busy={loading}>
      <table className="opportunities-table opportunity-invoice-table opportunity-recorded-invoice-table">
        <thead><tr>
          {canRecord && <th scope="col" className="recorded-invoice-actions">Actions</th>}
          {recordedColumns.map(([field, label]) => <th key={field} scope="col">{label}</th>)}
        </tr></thead>
        <tbody>
          {data.items.map(item => {
            const values = editingId === item.id ? edit?.values : undefined;
            return <tr key={item.id} ref={values ? rowRef : undefined} className={values ? 'recorded-invoice-editing' : undefined}>
              {canRecord && <td className="recorded-invoice-actions">{values ? <>
                <button key="save" type="submit" className="opportunities-button opportunities-button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
                <button type="button" className="opportunities-text-action" disabled={saving} onClick={closeEdit}>Cancel</button>
              </> : <button key="edit" type="button" className="opportunities-text-action" data-start-invoice-edit disabled={loading || Boolean(edit)}
                aria-label={`Edit ${item.invoiceNumber || item.estimateNumber || item.propertyName}`} onClick={() => startEdit(item)}><WorkspaceIcon name="edit" />Edit</button>}</td>}
              {recordedColumns.map(([field, label, kind, maxLength]) => {
                const editable = values && kind !== 'status' && (canEditWork || billingFields.includes(field));
                const value = item[field];
                const onChange = (next: string) => setEdit(current => current && { ...current, values: { ...current.values, [field]: next } });
                return <td key={field} className={kind === 'description' ? 'opportunity-invoice-work' : undefined}>
                  {editable ? kind === 'technician' ? <AssignedTechnicianSelect label={label} value={values[field]} disabled={saving} onChange={onChange} />
                    : kind === 'description' ? <textarea aria-label={label} value={values[field]} maxLength={maxLength} disabled={saving} rows={2} onChange={event => onChange(event.target.value)} />
                    : <input aria-label={label} value={values[field]} type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'money' ? 'decimal' : undefined}
                      maxLength={maxLength || undefined} list={field === 'propertyName' ? propertyListId : undefined}
                      required={field === 'propertyName'} disabled={saving} onChange={event => onChange(event.target.value)} />
                    : kind === 'status' ? <span className="opportunity-status opportunity-status-readonly opportunity-status-converted">{value || '—'}</span>
                    : kind === 'date' ? dateOnly(value) : kind === 'money' ? currency(value)
                    : kind === 'description' ? opportunityText(value) || '—' : field === 'propertyName' ? <strong>{value}</strong> : value || '—'}
                </td>;
              })}
            </tr>;
          })}
          {!data.items.length && <tr><td colSpan={recordedColumns.length + Number(canRecord)} className="opportunities-empty">
            {loading ? 'Loading recorded invoices…' : error ? 'Recorded invoices are unavailable.' : 'No recorded invoices found.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    </form>
    <footer className="opportunities-pagination">
      <span>{data.total ? (data.page - 1) * data.limit + 1 : 0}–{Math.min(data.page * data.limit, data.total)} of {data.total.toLocaleString()}</span>
      <button type="button" className="opportunities-icon-action" aria-label="Previous recorded invoices" disabled={loading || Boolean(edit) || data.page <= 1} onClick={() => setPage(data.page - 1)}><WorkspaceIcon name="chevron-left" /></button>
      <button type="button" className="opportunities-icon-action" aria-label="Next recorded invoices" disabled={loading || Boolean(edit) || data.page * data.limit >= data.total} onClick={() => setPage(data.page + 1)}><WorkspaceIcon name="chevron-right" /></button>
    </footer>
  </section>;
}

function PendingInvoices({ request, canRecord, onRecorded }: InvoiceProps) {
  const [items, setItems] = useState<InvoiceCandidate[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void request<InvoiceCandidate[]>('/pending-invoices', { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        setItems(data);
        setSelected(id => data.some(item => item.id === id) ? id : '');
      })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request, version]);

  async function record(event: FormEvent<HTMLFormElement>, item: InvoiceCandidate) {
    event.preventDefault();
    if (!canRecord || saving) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await request(`/${encodeURIComponent(item.id)}/invoice`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      });
      setItems(previous => previous.filter(row => row.id !== item.id));
      setSelected('');
      setMessage(`Invoice recorded for ${item.propertyName}.`);
      onRecorded?.();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="opportunities-table-section" aria-labelledby="invoice-queue-title">
    <div className="opportunities-table-heading">
      <div><h2 id="invoice-queue-title">Ready to invoice</h2>{!loading && !error && <span>{items.length.toLocaleString()} pending</span>}</div>
      <button type="button" className="opportunities-icon-action" aria-label="Refresh pending invoices" disabled={loading || saving}
        onClick={() => setVersion(current => current + 1)}><WorkspaceIcon name="refresh" /></button>
    </div>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
    {message && <p className="opportunities-message" role="status">{message}</p>}
    <div className="opportunities-table-wrap" role="region" aria-label="Pending invoices" tabIndex={0} aria-busy={loading}>
      <table className="opportunities-table opportunity-invoice-table">
        <thead><tr><th scope="col">Property</th><th scope="col">Opportunity name</th><th scope="col">Estimate</th><th scope="col">Amount</th><th scope="col">Repair date</th>{canRecord && <th scope="col">Invoice</th>}</tr></thead>
        <tbody>
          {items.map(item => <Fragment key={item.id}>
            <tr>
              <td><strong>{item.propertyName}</strong></td>
              <td className="opportunity-invoice-work">{opportunityText(item.name) || '—'}</td>
              <td>{item.estimateNumber || '—'}</td>
              <td>{currency(item.estimateAmount)}</td>
              <td>{dateOnly(item.actualRepairDate)}</td>
              {canRecord && <td><button type="button" className="opportunities-text-action" disabled={saving || loading}
                aria-expanded={selected === item.id} onClick={() => setSelected(selected === item.id ? '' : item.id)}>Record invoice</button></td>}
            </tr>
            {canRecord && selected === item.id && <tr><td colSpan={6}>
              <form className="opportunity-invoice-form" onSubmit={event => void record(event, item)}>
                <label>Invoice number<input name="invoiceNumber" maxLength={100} required /></label>
                <label>Invoice amount<input name="invoiceAmount" type="text" inputMode="decimal" pattern="[0-9]{1,12}(\.[0-9]{1,2})?" defaultValue={item.invoiceAmount ?? ''} required /></label>
                <label>Invoice date<input name="invoiceDate" type="date" defaultValue={item.invoiceDate?.slice(0, 10) ?? ''} required /></label>
                <button type="submit" className="opportunities-button opportunities-button-primary" disabled={saving || loading}>{saving ? 'Saving…' : 'Save invoice'}</button>
              </form>
            </td></tr>}
          </Fragment>)}
          {!items.length && <tr><td colSpan={canRecord ? 6 : 5} className="opportunities-empty">
            {loading ? 'Loading pending invoices…' : error ? 'Pending invoices are unavailable.' : 'No work is ready to invoice.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
