import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { currency, dateOnly, opportunityHasInvoice, opportunityText, type Opportunity } from './opportunityFields';
import { AssignedTechnicianSelect } from './OpportunityEditor';
import { WorkspaceIcon } from './WorkspaceIcon';
import { WorkspaceActionsMenu } from './WorkspaceActionsMenu';
import { SearchField } from './SearchField';

type OpportunityRequest = <T>(path: string, init?: RequestInit) => Promise<T>;
type InvoiceProps = { request: OpportunityRequest; canRecord: boolean; onRecorded?: () => void };
type RecordedInvoiceProps = InvoiceProps & { properties: string[] };
type RecordedInvoice = Pick<Opportunity, 'id' | 'propertyName' | 'estimateNumber' | 'name' | 'status'
  | 'creationDate' | 'approvalDate' | 'actualRepairDate' | 'assignedTechnician' | 'estimateAmount'
  | 'invoiceNumber' | 'invoiceAmount' | 'invoiceDate'>;
type InvoiceRow = RecordedInvoice & Partial<Pick<Opportunity, 'purchaseOrder'>>;
type RecordedInvoicesResult = { items: RecordedInvoice[]; total: number; page: number; limit: number };
const invoiceDetails = [
  ['invoiceNumber', 'Invoice number', 'text', 100],
  ['invoiceAmount', 'Invoice amount', 'money', 40],
  ['invoiceDate', 'Invoice date', 'date', 0],
] as const;
const opportunityColumns = [
  ['propertyName', 'Client', 'text', 500],
  ['estimateNumber', 'Estimate number', 'text', 100],
  ['name', 'Opportunity name', 'description', 30000],
  ['status', 'Status', 'status', 0],
  ['creationDate', 'Creation date', 'date', 0],
  ['approvalDate', 'Approval date', 'date', 0],
  ['actualRepairDate', 'Repair date', 'date', 0],
  ['assignedTechnician', 'Assigned technician', 'technician', 300],
  ['estimateAmount', 'Estimate amount', 'money', 40],
] as const;
const invoiceColumns = [...opportunityColumns, ...invoiceDetails] as const;
const readyInvoiceColumns = [...opportunityColumns, ['purchaseOrder', 'PO', 'text', 120], ...invoiceDetails] as const;
type InvoiceColumn = typeof readyInvoiceColumns[number];
type RecordedField = Exclude<keyof RecordedInvoice, 'id'>;
type InvoiceDraft = Record<RecordedField, string>;

function invoiceCellValue(item: InvoiceRow, field: InvoiceColumn[0], kind: InvoiceColumn[2]) {
  const value = item[field] ?? null;
  if (kind === 'status') {
    const statusClass = (value ?? '').toLowerCase().replaceAll(' ', '-');
    return <span className={`opportunity-status opportunity-status-readonly opportunity-status-${statusClass}`}>{value || '—'}</span>;
  }
  if (kind === 'date') return dateOnly(value);
  if (kind === 'money') return currency(value);
  if (kind === 'description') return opportunityText(value) || '—';
  if (field === 'propertyName') return <strong>{value}</strong>;
  return value || '—';
}

function invoiceDraft(item: RecordedInvoice): InvoiceDraft {
  return Object.fromEntries(invoiceColumns.map(([field, , kind]) => [
    field, kind === 'date' ? item[field]?.slice(0, 10) ?? '' : kind === 'description' ? opportunityText(item[field]) : String(item[field] ?? ''),
  ])) as InvoiceDraft;
}

async function exportInvoices(items: InvoiceRow[], sheetName: string, fileName: string, columns: readonly InvoiceColumn[] = invoiceColumns) {
  const { downloadInvoiceWorkbook } = await import('./invoiceWorkbook');
  const rows = items.map(item => columns.map(([field, , kind]) => {
    const value = item[field];
    if (value == null || value === '') return null;
    if (kind === 'money') return Number(value);
    if (kind === 'date') return new Date(`${value.slice(0, 10)}T00:00:00Z`);
    if (kind === 'description') return opportunityText(value);
    return value;
  }));
  downloadInvoiceWorkbook(sheetName, fileName, columns.map(([, label]) => label), rows);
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

function RecordedInvoices({ request, canRecord, properties, onRecorded }: RecordedInvoiceProps) {
  const [data, setData] = useState<RecordedInvoicesResult>({ items: [], total: 0, page: 1, limit: 25 });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<{ item: RecordedInvoice; values: InvoiceDraft } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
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
    window.requestAnimationFrame(() => row?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus({ preventScroll: true }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRecord || !edit || saving) return;
    const previous = invoiceDraft(edit.item);
    const changes = Object.fromEntries(invoiceColumns.flatMap(([field]) => {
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

  async function download() {
    setExporting(true);
    setExportError('');
    try {
      const searchParams = new URLSearchParams({ search: search.trim() });
      const items = await request<RecordedInvoice[]>(`/recorded-invoices/export?${searchParams}`);
      await exportInvoices(items, 'Recorded invoices', 'recorded-invoices');
    } catch (failure) {
      setExportError(`Could not download recorded invoices. ${(failure as Error).message}`);
    } finally { setExporting(false); }
  }

  return <section className="opportunities-table-section" aria-labelledby="recorded-invoices-title">
    <div className="opportunities-table-heading">
      <div><h2 id="recorded-invoices-title">Recorded invoices</h2>{!loading && !error && <span>{data.total.toLocaleString()} recorded</span>}</div>
      <div className="opportunities-table-tools opportunities-invoice-toolbar opportunities-invoice-toolbar-recorded">
        <div className="opportunities-invoice-search"><SearchField aria-label="Search recorded invoices" placeholder="Search property, estimate or invoice…" value={search}
          disabled={Boolean(edit)} onChange={event => { setSearch(event.target.value); setPage(1); }} /></div>
        <button type="button" className="opportunities-button opportunities-button-secondary" disabled={loading || exporting || Boolean(edit)}
          onClick={() => void download()}><WorkspaceIcon name="download" />{exporting ? 'Downloading…' : 'Download Excel'}</button>
        <button type="button" className="opportunities-icon-action" aria-label="Refresh recorded invoices" disabled={loading || Boolean(edit)}
          onClick={() => setVersion(value => value + 1)}><WorkspaceIcon name="refresh" /></button>
      </div>
    </div>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
    {saveError && <p className="opportunities-message opportunities-error" role="alert">{saveError}</p>}
    {exportError && <p className="opportunities-message opportunities-error" role="alert">{exportError}</p>}
    {message && <p className="opportunities-message" role="status">{message}</p>}
    <form onSubmit={event => void save(event)} onKeyDown={event => {
      if (event.key !== 'Escape' || !edit || saving || event.defaultPrevented) return;
      event.preventDefault();
      closeEdit();
    }}>
    {canRecord && <datalist id={propertyListId}>{properties.map(name => <option key={name} value={name} />)}</datalist>}
    <div className="opportunities-table-wrap" role="region" aria-label="Recorded invoices" tabIndex={0} aria-busy={loading}>
      <table className="opportunities-table opportunity-invoice-table opportunity-recorded-invoice-table">
        <thead><tr>
          {invoiceColumns.map(([field, label, kind]) => <th key={field} scope="col" className={kind === 'technician' ? 'recorded-invoice-technician' : undefined}>{label}</th>)}
          {canRecord && <th scope="col" className="recorded-invoice-actions" aria-label="Actions" />}
        </tr></thead>
        <tbody>
          {data.items.map(item => {
            const values = editingId === item.id ? edit?.values : undefined;
            return <tr key={item.id} ref={values ? rowRef : undefined} className={values ? 'recorded-invoice-editing' : undefined}>
              {invoiceColumns.map(([field, label, kind, maxLength]) => {
                const editable = values && kind !== 'status';
                const onChange = (next: string) => setEdit(current => current && { ...current, values: { ...current.values, [field]: next } });
                return <td key={field} className={kind === 'description' ? 'opportunity-invoice-work' : kind === 'technician' ? 'recorded-invoice-technician' : undefined}>
                  {editable ? kind === 'technician' ? <AssignedTechnicianSelect label={label} value={values[field]} disabled={saving} onChange={onChange} compact />
                    : kind === 'description' ? <textarea aria-label={label} value={values[field]} maxLength={maxLength} disabled={saving} rows={2} onChange={event => onChange(event.target.value)} />
                    : <input aria-label={label} value={values[field]} type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'money' ? 'decimal' : undefined}
                      maxLength={maxLength || undefined} list={field === 'propertyName' ? propertyListId : undefined}
                      required={field === 'propertyName'} disabled={saving} onChange={event => onChange(event.target.value)} />
                    : invoiceCellValue(item, field, kind)}
                </td>;
              })}
              {canRecord && <td className="recorded-invoice-actions">{values ? <>
                <button key="save" type="submit" className="opportunities-button opportunities-button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
                <button type="button" className="opportunities-text-action" disabled={saving} onClick={closeEdit}>Cancel</button>
              </> : <WorkspaceActionsMenu label={`Actions for invoice ${item.invoiceNumber || item.estimateNumber || item.propertyName}`}
                disabled={loading || Boolean(edit)} actions={[{ label: 'Edit', icon: 'edit', onSelect: () => startEdit(item) }]} />}</td>}
            </tr>;
          })}
          {!data.items.length && <tr><td colSpan={invoiceColumns.length + Number(canRecord)} className="opportunities-empty">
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
  const [items, setItems] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [version, setVersion] = useState(0);
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const formPrefix = useId();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void request<InvoiceRow[]>('/pending-invoices', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setItems(data); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request, version]);

  async function record(event: FormEvent<HTMLFormElement>, item: RecordedInvoice) {
    event.preventDefault();
    if (!canRecord || savingId || loading) return;
    const fields = new FormData(event.currentTarget);
    const invoice = {
      invoiceNumber: String(fields.get('invoiceNumber') ?? '').trim(),
      invoiceAmount: String(fields.get('invoiceAmount') ?? ''),
      invoiceDate: String(fields.get('invoiceDate') ?? ''),
    };
    if (!invoice.invoiceNumber) { setError('Enter an invoice number.'); return; }
    setSavingId(item.id);
    setError('');
    setMessage('');
    try {
      await request(`/${encodeURIComponent(item.id)}/invoice`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invoice),
      });
      setItems(previous => previous.filter(row => row.id !== item.id));
      setMessage(`Invoice recorded for ${item.propertyName}.`);
      onRecorded?.();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSavingId('');
    }
  }

  async function download() {
    setExporting(true);
    setExportError('');
    try { await exportInvoices(items, 'Ready to invoice', 'ready-to-invoice', readyInvoiceColumns); }
    catch (failure) { setExportError(`Could not download pending invoices. ${(failure as Error).message}`); }
    finally { setExporting(false); }
  }

  return <section className="opportunities-table-section" aria-labelledby="invoice-queue-title">
    <div className="opportunities-table-heading">
      <div><h2 id="invoice-queue-title">Ready to invoice</h2>{!loading && !error && <span>{items.length.toLocaleString()} pending</span>}</div>
      <div className="opportunities-table-tools opportunities-invoice-toolbar">
        <button type="button" className="opportunities-button opportunities-button-secondary" disabled={loading || exporting || Boolean(savingId) || Boolean(error && !items.length)}
          onClick={() => void download()}><WorkspaceIcon name="download" />{exporting ? 'Downloading…' : 'Download Excel'}</button>
        <button type="button" className="opportunities-icon-action" aria-label="Refresh pending invoices" disabled={loading || Boolean(savingId)}
          onClick={() => setVersion(current => current + 1)}><WorkspaceIcon name="refresh" /></button>
      </div>
    </div>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
    {exportError && <p className="opportunities-message opportunities-error" role="alert">{exportError}</p>}
    {message && <p className="opportunities-message" role="status">{message}</p>}
    <div className="opportunities-table-wrap" role="region" aria-label="Pending invoices" tabIndex={0} aria-busy={loading}>
      <table className="opportunities-table opportunity-invoice-table opportunity-ready-invoice-table">
        <thead><tr>
          {readyInvoiceColumns.map(([field, label]) => <th key={field} scope="col" className={field === 'purchaseOrder' ? 'ready-invoice-po' : undefined}>{label}</th>)}
          {canRecord && <th scope="col" aria-label="Actions" />}
        </tr></thead>
        <tbody>
          {items.map(item => {
            const formId = `${formPrefix}-${item.id}`;
            const saving = savingId === item.id;
            const rowLabel = item.estimateNumber ? `estimate ${item.estimateNumber}` : item.propertyName;
            return <tr key={item.id}>
              {readyInvoiceColumns.map(([field, label, kind, maxLength]) => {
                const editable = canRecord && invoiceDetails.some(([invoiceField]) => invoiceField === field);
                return <td key={field} className={kind === 'description' ? 'opportunity-invoice-work' : undefined}>
                  {editable ? <input form={formId} name={field} aria-label={`${label} for ${rowLabel}`}
                    type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'money' ? 'decimal' : undefined}
                    pattern={kind === 'money' ? '[0-9]{1,12}(\\.[0-9]{1,2})?' : undefined} maxLength={maxLength || undefined}
                    defaultValue={kind === 'date' ? item[field]?.slice(0, 10) ?? '' : item[field] ?? ''}
                    required disabled={saving || loading} /> : invoiceCellValue(item, field, kind)}
                </td>;
              })}
              {canRecord && <td className="ready-invoice-actions">
                <form id={formId} onSubmit={event => void record(event, item)}>
                  <button type="submit" className="opportunities-button opportunities-button-primary" aria-label={`Save invoice for ${rowLabel}`}
                    disabled={Boolean(savingId) || loading}>{saving ? 'Saving…' : 'Save invoice'}</button>
                </form>
              </td>}
            </tr>;
          })}
          {!items.length && <tr><td colSpan={readyInvoiceColumns.length + Number(canRecord)} className="opportunities-empty">
            {loading ? 'Loading pending invoices…' : error ? 'Pending invoices are unavailable.' : 'No work is ready to invoice.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
