import { useEffect, useRef, useState, type ReactNode } from 'react';
import { API_URL, apiFetch } from './api';
import { OpportunityPropertyPicker } from './OpportunityPropertyPicker';
import { WorkspaceIcon } from './WorkspaceIcon';
import { WorkspaceActionsMenu } from './WorkspaceActionsMenu';
import { OpportunityEditor } from './OpportunityEditor';
import { OpportunityCategoryCatalog } from './OpportunityCategoryCatalog';
import { OpportunityContractorCatalog } from './OpportunityContractorCatalog';
import { OpportunityEstimateAlerts } from './OpportunityEstimateAlerts';
import { OpportunityMailDialog, type OpportunityMailStatus } from './OpportunityMailDialog';
import { OpportunityApprovedMap } from './OpportunityApprovedMap';
import { OpportunityInvoices } from './OpportunityInvoices';
import { OpportunityComments } from './OpportunityComments';
import { OpportunityEstimateEmails, type EstimateEmailProperty } from './OpportunityEstimateEmails';
import { XimeOpportunityUpdates } from './XimeOpportunityUpdates';
import { opportunityDurationLabel, currency, dateOnly, defaultOpportunityColumns, opportunityCategoryNames, opportunityFields, opportunityHasInvoice, opportunityStatuses, opportunityText, type Opportunity, type OpportunityCategory, type OpportunityCategoryCatalog as CategoryCatalog, type OpportunitySubcategory, type OpportunityField, type opportunityPayload } from './opportunityFields';
import './OpportunitiesPage.css';

type Filters = { search: string; status: string; property: string; category: string; contractor: string; technician: string; from: string; to: string; sort: string; direction: string };
const emptyFilters: Filters = { search: '', status: '', property: '', category: '', contractor: '', technician: '', from: '', to: '', sort: 'creationDate', direction: 'desc' };
type Result = { items: Opportunity[]; total: number; page: number; limit: number; stats: { all: number; pending: number; accepted: number; converted: number }; facets: { statuses: string[]; properties: string[]; categories: string[]; contractors: string[]; contractorOptions?: string[]; technicians: string[]; hasUnspecifiedStatus: boolean } };
const initialResult: Result = { items: [], total: 0, page: 1, limit: 25, stats: { all: 0, pending: 0, accepted: 0, converted: 0 }, facets: { statuses: [], properties: [], categories: [], contractors: [], technicians: [], hasUnspecifiedStatus: false } };
const columnsKey = 'bluelife-opportunity-columns-v1';
const allOpportunityTabs = [
  { id: 'records', label: 'Opportunities' },
  { id: 'estimate-emails', label: 'Estimate Emails' },
  { id: 'xime-updates', label: 'Updates' },
] as const;
type OpportunityTab = (typeof allOpportunityTabs)[number]['id'];
const propertyNameKey = (name: string) => name.trim().toLowerCase();
function uniquePropertyNames(names: string[]) {
  const byName = new Map<string, string>();
  for (const name of names) {
    const key = propertyNameKey(name);
    if (key && !byName.has(key)) byName.set(key, name.trim());
  }
  return [...byName.values()].sort((a, b) => a.localeCompare(b));
}
function savedColumns() {
  try { const value = JSON.parse(localStorage.getItem(columnsKey) || 'null'); if (Array.isArray(value)) { const valid = value.filter((key): key is OpportunityField => opportunityFields.some(([field]) => field === key)); if (valid.length) return valid; } } catch { /* Use the shared default. */ }
  return defaultOpportunityColumns;
}
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_URL}/opportunities${path}`, init), data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Could not complete this action.');
  return data as T;
}
export function InvoicingPage({ sidebar, canRecord, properties, onBack, onRecorded }: {
  sidebar: ReactNode; canRecord: boolean; properties: string[]; onBack?: () => void; onRecorded?: () => void;
}) {
  return <div className="page app-page opportunities-page">{sidebar}
    <header className="area-page-header opportunities-header">
      <div><span className="area-eyebrow">OPPORTUNITIES</span><h1>Invoicing</h1><p>Pending repairs ready to invoice and recorded invoices.</p></div>
      {onBack && <button type="button" className="opportunities-button opportunities-button-secondary" onClick={onBack}>
        <WorkspaceIcon name="chevron-left" />Back to opportunities
      </button>}
    </header>
    <OpportunityInvoices request={request} canRecord={canRecord} properties={properties} onRecorded={onRecorded} />
  </div>;
}

export function OpportunitiesPage({ sidebar, directoryProperties, directoryLoading, directoryLoadFailed, canEdit, canDelete }: {
  sidebar: ReactNode;
  directoryProperties: EstimateEmailProperty[];
  directoryLoading: boolean;
  directoryLoadFailed: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [activeTab, setActiveTab] = useState<OpportunityTab>('records');
  const [ximeUpdatesEnabled, setXimeUpdatesEnabled] = useState(false);
  const opportunityTabs = ximeUpdatesEnabled ? allOpportunityTabs : allOpportunityTabs.slice(0, 2);
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const properties = directoryProperties.map(property => property.name);
  const [data, setData] = useState(initialResult), [filters, setFilters] = useState(emptyFilters), [page, setPage] = useState(1), [limit, setLimit] = useState(25);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const [version, setVersion] = useState(0), [moreFilters, setMoreFilters] = useState(false), [columns, setColumns] = useState<OpportunityField[]>(savedColumns);
  const [editing, setEditing] = useState<Opportunity | 'new' | null>(null), [viewOnly, setViewOnly] = useState(false);
  const [integrationOpen, setIntegrationOpen] = useState(false), [integration, setIntegration] = useState<OpportunityMailStatus | null>(null);
  const [billing, setBilling] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [commentsFor, setCommentsFor] = useState<Opportunity | null>(null);
  const [contractorCatalogOpen, setContractorCatalogOpen] = useState(false);
  const [catalog, setCatalog] = useState<CategoryCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [catalogVersion, setCatalogVersion] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)); query.set('page', String(page)); query.set('limit', String(limit));
  const queryString = query.toString();
  const mapQueryString = new URLSearchParams(Object.entries(filters).filter(([key, value]) => value && key !== 'sort' && key !== 'direction')).toString();
  useEffect(() => {
    const controller = new AbortController();
    void request<{ enabled: boolean }>('/xime-updates/access', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setXimeUpdatesEnabled(result.enabled === true); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true); setError('');
      void request<Result>(`?${queryString}`, { signal: controller.signal }).then(setData).catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [queryString, version]);
  useEffect(() => { if (canEdit) void request<typeof integration>('/integration').then(setIntegration).catch(() => undefined); }, [canEdit, version]);
  useEffect(() => {
    const controller = new AbortController();
    setCatalogError('');
    void request<CategoryCatalog>('/category-catalog', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setCatalog(result); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setCatalogError(failure.message); });
    return () => controller.abort();
  }, [catalogVersion, version]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') setVersion(value => value + 1); };
    const timer = window.setInterval(refresh, 60000); window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  function changeFilter(field: keyof Filters, value: string) { setFilters((current) => ({ ...current, [field]: value })); setPage(1); }
  function searchOpportunities(search: string) {
    setFilters(current => ({ ...current, search, property: '' }));
    setPage(1);
  }
  function filterByProperty(property: string) {
    setFilters(current => ({ ...current, property, search: '' }));
    setPage(1);
  }
  function showEditor(item: Opportunity | 'new', view = false) { setEditing(item); setViewOnly(view); setError(''); }
  function retryCatalog() { setCatalogVersion(value => value + 1); }
  async function addContractor(value: string) {
    const { name } = await request<{ name: string }>('/contractor-options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: value }) });
    setData(current => {
      const names = current.facets.contractorOptions ?? current.facets.contractors;
      return { ...current, facets: { ...current.facets, contractorOptions: [...new Set([...names, name])].sort((a, b) => a.localeCompare(b)) } };
    });
    setVersion(current => current + 1);
    return name;
  }
  async function addCategory(name: string) {
    const category = await request<OpportunityCategory>('/category-catalog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    setCatalog(current => current?.some(item => item.id === category.id) ? current : [...(current ?? []), { ...category, subcategories: [] }].sort((a, b) => a.name.localeCompare(b.name)));
    retryCatalog();
  }
  async function addSubcategory(categoryId: string, name: string) {
    const { category, ...entry } = await request<OpportunitySubcategory>(`/category-catalog/${encodeURIComponent(categoryId)}/subcategories`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    setCatalog(current => current?.map(item => item.id === category.id && !item.subcategories.some(subcategory => subcategory.id === entry.id)
      ? { ...item, subcategories: [...item.subcategories, entry].sort((a, b) => a.name.localeCompare(b.name)) } : item) ?? null);
    retryCatalog();
    return { ...entry, category };
  }
  async function openMapOpportunity(id: string) {
    if (busy) return; setBusy(true); setError('');
    try { showEditor(await request<Opportunity>(`/${encodeURIComponent(id)}`), true); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  async function save(payload: ReturnType<typeof opportunityPayload>, id?: string) {
    const path = id ? `/${encodeURIComponent(id)}` : '';
    const saved = await request<Opportunity>(path, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (id) setData(current => ({ ...current, items: current.items.map(item => item.id === id ? { ...item, ...saved } : item) }));
    setMessage(id ? 'Opportunity updated.' : 'Opportunity created.'); setVersion((value) => value + 1);
  }
  async function changeStatus(item: Opportunity, status: string) {
    if (busy) return; setBusy(true); setError('');
    try { await request(`/${encodeURIComponent(item.id)}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: status || null }) }); setVersion((value) => value + 1); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  async function remove(item: Opportunity) {
    if (!canDelete || busy || !window.confirm(`Delete opportunity ${item.estimateNumber ? `#${item.estimateNumber}` : ''} for ${item.propertyName}?`)) return;
    setBusy(true); setError('');
    try { await request(`/${item.id}`, { method: 'DELETE' }); setVersion((value) => value + 1); setMessage('Opportunity deleted.'); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  async function importCsv(file?: File) {
    if (!file || busy) return; setBusy(true); setError(''); setMessage('');
    try { const body = new FormData(); body.append('file', file); const result = await request<{ rows: number; inserted: number; skipped: number }>('/import', { method: 'POST', body }); setMessage(`${result.inserted.toLocaleString()} opportunities imported · ${result.skipped.toLocaleString()} identical rows already loaded.`); setPage(1); setVersion((value) => value + 1); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  async function exportCsv() {
    setBusy(true); setError('');
    try { const response = await apiFetch(`${API_URL}/opportunities/export?${queryString}`); if (!response.ok) throw new Error('Could not export opportunities.'); const blob = await response.blob(), url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'opportunities.csv'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  function chooseColumns(next: OpportunityField[]) { if (!next.length) return; setColumns(next); try { localStorage.setItem(columnsKey, JSON.stringify(next)); } catch { /* The current view still works without browser storage. */ } }
  const fields = columns.flatMap((key) => opportunityFields.filter(([field]) => field === key));
  const propertyOptions = [...new Set(properties.map(name => name.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const searchProperties = uniquePropertyNames([...properties, ...data.facets.properties]);
  const contractorOptions = data.facets.contractorOptions ?? data.facets.contractors;
  const statusOptions = [...new Set([...opportunityStatuses, ...data.facets.statuses])];
  function cell(item: Opportunity, field: OpportunityField, kind: string) {
    if (kind === 'status') {
      const statusClass = `opportunity-status opportunity-status-${(item.status || '').toLowerCase().replaceAll(' ', '-')}`;
      return canEdit && !opportunityHasInvoice(item)
        ? <select aria-label={`Status for estimate ${item.estimateNumber || item.id}`} disabled={busy || loading} className={statusClass} value={item.status || ''} onChange={(event) => void changeStatus(item, event.target.value)}><option value="">Not recorded</option>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select>
        : <span className={statusClass + ' opportunity-status-readonly'}>{item.status || 'Not recorded'}</span>;
    }
    if (field === 'approvalTime') return opportunityDurationLabel(item.creationDate, item.approvalDate);
    if (field === 'repairTime') return opportunityDurationLabel(item.approvalDate, item.actualRepairDate);
    if (field === 'invoiceTime') return opportunityDurationLabel(item.actualRepairDate, item.invoiceDate);
    if (kind === 'money') return <span className="opportunity-money">{currency(item[field] as string | null)}</span>;
    if (kind === 'date') return dateOnly(item[field] as string | null);
    if (field === 'categories') {
      const categories = opportunityCategoryNames(item);
      return <span className="opportunity-category-list" title={categories.join(', ')}>{categories.slice(0, 2).map(category => <span key={category}>{category}</span>)}{categories.length > 2 && <small>+{categories.length - 2}</small>}{!categories.length && '—'}</span>;
    }
    if (field === 'inSkimmer') return item.inSkimmer === null ? '—' : item.inSkimmer ? 'Yes' : 'No';
    if (field === 'propertyName' || field === 'name') return <button type="button" className={`opportunity-text-button${field === 'propertyName' ? ' opportunity-property-name' : ''}`} onClick={() => showEditor(item, true)} title={opportunityText(item[field])}>{opportunityText(item[field]) || '—'}</button>;
    return item[field] || '—';
  }
  if (billing) return <InvoicingPage sidebar={sidebar} canRecord={canEdit} properties={properties}
    onBack={() => setBilling(false)} onRecorded={() => setVersion(value => value + 1)} />;

  return <div className="page app-page opportunities-page">{sidebar}
    <header className="area-page-header opportunities-header opportunities-main-header">
      <div><span className="area-eyebrow">COMMERCIAL OPERATIONS</span><h1>Opportunities</h1><p>{activeTab === 'records'
        ? 'Estimates, approvals, repairs and invoicing in one shared workspace.'
        : activeTab === 'estimate-emails' ? 'Find estimate email addresses and comments by property.'
          : 'Review changes to estimate approver email addresses.'}</p></div>
      <div className="opportunities-header-actions" hidden={activeTab !== 'records'}>
        <OpportunityEstimateAlerts request={request} onOpenOpportunity={id => void openMapOpportunity(id)} />
        <button type="button" className="opportunities-button opportunities-button-secondary" onClick={() => setBilling(true)}><WorkspaceIcon name="contract" />Invoice</button>
        {canEdit && <>
        <button type="button" className="opportunities-button opportunities-button-secondary" onClick={() => setCatalogOpen(true)}><WorkspaceIcon name="layers" />Category catalog</button>
        <button type="button" className="opportunities-button opportunities-button-secondary" onClick={() => setContractorCatalogOpen(true)}><WorkspaceIcon name="users" />Contractor catalog</button>
        <button type="button" className="opportunities-button opportunities-button-primary" disabled={busy} onClick={() => showEditor('new')}><WorkspaceIcon name="plus" />New opportunity</button>
        </>}
      </div>
    </header>
    <div className="opportunities-tabs" role="tablist" aria-label="Opportunities views">
      {opportunityTabs.map(({ id, label }, index) => <button
        key={id}
        ref={element => { tabButtons.current[index] = element; }}
        id={`opportunities-tab-${id}`}
        type="button"
        role="tab"
        aria-selected={activeTab === id}
        aria-controls={`opportunities-panel-${id}`}
        tabIndex={activeTab === id ? 0 : -1}
        onClick={() => setActiveTab(id)}
        onKeyDown={event => {
          const last = opportunityTabs.length - 1;
          const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
            : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
            : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
          if (next === null) return;
          event.preventDefault();
          setActiveTab(opportunityTabs[next].id);
          tabButtons.current[next]?.focus();
        }}
      >{label}</button>)}
    </div>
    <div id="opportunities-panel-records" role="tabpanel" aria-labelledby="opportunities-tab-records" tabIndex={0} hidden={activeTab !== 'records'}>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}<button type="button" onClick={() => setVersion((value) => value + 1)}>Retry</button></p>}{message && <p className="opportunities-message" role="status">{message}<button type="button" aria-label="Dismiss message" onClick={() => setMessage('')}><WorkspaceIcon name="close" /></button></p>}
    <section className="opportunities-kpis" aria-label="Opportunity quick views">{([['', 'All opportunities', data.stats.all, 'layers', 'all'], ['Pending', 'Pending', data.stats.pending, 'clock', 'pending'], ['Accepted', 'Accepted', data.stats.accepted, 'check-circle', 'accepted'], ['Converted', 'Converted', data.stats.converted, 'contract', 'converted']] as const).map(([value, label, count, icon, tone]) => <button type="button" key={value} className={`opportunity-kpi opportunity-kpi-${tone}`} aria-pressed={filters.status === value} onClick={() => changeFilter('status', value)}><span className="opportunity-kpi-icon"><WorkspaceIcon name={icon} /></span><span><span>{label}</span><strong>{count.toLocaleString()}</strong></span></button>)}</section>
    <section className="opportunities-filters" aria-label="Opportunity filters"><OpportunityPropertyPicker properties={searchProperties} value={filters.property || filters.search} selectedProperty={filters.property} onSearch={searchOpportunities} onSelect={filterByProperty} /><label><span className="opportunities-sr-only">Status filter</span><select aria-label="Status filter" value={filters.status} onChange={(event) => changeFilter('status', event.target.value)}><option value="">All statuses</option>{data.facets.statuses.map((status) => <option key={status}>{status}</option>)}{data.facets.hasUnspecifiedStatus && <option value="__NOT_RECORDED__">Not recorded</option>}</select></label><label><select aria-label="Category filter" value={filters.category} onChange={(event) => changeFilter('category', event.target.value)}><option value="">All categories</option>{data.facets.categories.map((name) => <option key={name}>{name}</option>)}</select></label><button type="button" className="opportunities-text-action" onClick={() => { setFilters(emptyFilters); setPage(1); }}>Clear filters</button>
      <div className="opportunities-filter-tools"><button type="button" aria-expanded={moreFilters} onClick={() => setMoreFilters(!moreFilters)}><WorkspaceIcon name="sliders" />More filters</button></div>
      {moreFilters && <div className="opportunities-more-filters"><label>Contractor<select aria-label="Contractor filter" value={filters.contractor} onChange={(event) => changeFilter('contractor', event.target.value)}><option value="">All contractors</option>{data.facets.contractors.map((value) => <option key={value}>{value}</option>)}<option value="__NOT_RECORDED__">Not recorded</option></select></label><label>Assigned technician<select aria-label="Technician filter" value={filters.technician} onChange={(event) => changeFilter('technician', event.target.value)}><option value="">All technicians</option>{data.facets.technicians.map((value) => <option key={value}>{value}</option>)}<option value="__NOT_RECORDED__">Not recorded</option></select></label><label>Created / received from<input type="date" aria-label="Created from" value={filters.from} onChange={(event) => changeFilter('from', event.target.value)} /></label><label>To<input type="date" aria-label="Created to" value={filters.to} min={filters.from || undefined} onChange={(event) => changeFilter('to', event.target.value)} /></label></div>}
    </section>
    <OpportunityApprovedMap query={mapQueryString} version={version} disabled={busy} onOpenOpportunity={id => void openMapOpportunity(id)} />
    <section className="opportunities-table-section"><div className="opportunities-table-heading"><div><h2>Opportunity history</h2><span>{data.total.toLocaleString()} records</span></div><div className="opportunities-table-tools"><select aria-label="Sort opportunities" value={`${filters.sort}:${filters.direction}`} onChange={(event) => { const [sort, direction] = event.target.value.split(':'); setFilters({ ...filters, sort, direction }); setPage(1); }}><option value="creationDate:desc">Newest first</option><option value="creationDate:asc">Oldest first</option><option value="estimateAmount:desc">Highest estimate</option><option value="estimateAmount:asc">Lowest estimate</option><option value="propertyName:asc">Property A–Z</option><option value="invoiceDate:desc">Latest invoice</option></select><details className="opportunities-column-picker"><summary><WorkspaceIcon name="layers" />Columns <small>{columns.length}/{opportunityFields.length}</small></summary><div><div className="opportunities-column-presets"><button type="button" onClick={() => chooseColumns([...opportunityFields.map(([field]) => field)])}>Show all</button><button type="button" onClick={() => chooseColumns(defaultOpportunityColumns)}>Reset</button></div>{opportunityFields.map(([field, label]) => <label key={field}><input type="checkbox" checked={columns.includes(field)} disabled={columns.length === 1 && columns[0] === field} onChange={(event) => chooseColumns(event.target.checked ? [...columns, field] : columns.filter((value) => value !== field))} />{label}</label>)}</div></details><button type="button" className="opportunities-text-action" disabled={busy || loading} onClick={() => void exportCsv()}><WorkspaceIcon name="download" />Export</button><button type="button" className="opportunities-icon-action" disabled={busy || loading} aria-label="Refresh opportunities" onClick={() => setVersion((value) => value + 1)}><WorkspaceIcon name="refresh" /></button></div></div>
      <div className="opportunities-table-wrap" aria-busy={loading}><table className="opportunities-table" style={{ minWidth: fields.reduce((sum, [, , , , width]) => sum + width, 50) + 150 }}><colgroup>{fields.map(([field, , , , width]) => <col key={field} style={{ width }} />)}<col style={{ width: 150 }} /><col style={{ width: 50 }} /></colgroup><thead><tr>{fields.map(([field, label]) => <th key={field}>{label}</th>)}<th>Comments</th><th aria-label="Actions" /></tr></thead><tbody>{loading && !data.items.length ? <tr><td colSpan={fields.length + 2} className="opportunities-empty">Loading opportunities…</td></tr> : data.items.length ? data.items.map((item) => <tr key={item.id}>{fields.map(([field, , kind]) => <td key={field}>{cell(item, field, kind)}</td>)}<td><button type="button" className="opportunity-comments-trigger" onClick={() => setCommentsFor(item)}><WorkspaceIcon name="comments" />Add / view</button></td><td className="opportunities-action-cell"><WorkspaceActionsMenu label={`Actions for opportunity ${item.id}`} disabled={busy || loading} actions={[{ label: 'View details', icon: 'info', onSelect: () => showEditor(item, true) }, ...(canEdit ? [{ label: 'Edit opportunity', icon: 'edit' as const, onSelect: () => showEditor(item) }] : []), ...(canDelete ? [{ label: 'Delete opportunity', icon: 'trash' as const, danger: true, onSelect: () => void remove(item) }] : [])]} /></td></tr>) : <tr><td colSpan={fields.length + 2} className="opportunities-empty">No opportunities match these filters.</td></tr>}</tbody></table></div>
      <footer className="opportunities-pagination">
        {canEdit && <div className="opportunities-secondary-actions">
          <button type="button" className="opportunities-text-action" onClick={() => setIntegrationOpen(true)}><WorkspaceIcon name="mail" />Email intake</button>
          <button type="button" className="opportunities-text-action" disabled={busy} onClick={() => fileInput.current?.click()}><WorkspaceIcon name="upload" />Import CSV</button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" hidden aria-label="Import opportunities CSV" onChange={(event) => void importCsv(event.target.files?.[0])} />
        </div>}
        <label>Rows<select aria-label="Rows per page" value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }}>{[25, 50, 100].map((size) => <option key={size}>{size}</option>)}</select></label><span>{data.total ? (data.page - 1) * data.limit + 1 : 0}–{Math.min(data.page * data.limit, data.total)} of {data.total.toLocaleString()}</span><button type="button" className="opportunities-icon-action" aria-label="Previous opportunities" disabled={loading || data.page <= 1} onClick={() => setPage(data.page - 1)}><WorkspaceIcon name="chevron-left" /></button><button type="button" className="opportunities-icon-action" aria-label="Next opportunities" disabled={loading || data.page * data.limit >= data.total} onClick={() => setPage(data.page + 1)}><WorkspaceIcon name="chevron-right" /></button></footer>
    </section>
    {canEdit && catalogOpen && <OpportunityCategoryCatalog catalog={catalog} loadError={catalogError} onRetry={retryCatalog} onAddCategory={addCategory} onAddSubcategory={addSubcategory} onClose={() => setCatalogOpen(false)} />}
    {canEdit && contractorCatalogOpen && <OpportunityContractorCatalog contractors={contractorOptions} loading={loading} onAdd={addContractor} onClose={() => setContractorCatalogOpen(false)} />}
    {editing && <OpportunityEditor key={`${editing === 'new' ? 'new' : editing.id}-${viewOnly}`} item={editing === 'new' ? null : editing} viewOnly={viewOnly} properties={propertyOptions} statuses={data.facets.statuses} contractors={contractorOptions} onAddContractor={addContractor} catalog={catalog} catalogError={catalogError} onRetryCatalog={retryCatalog} onAddSubcategory={canEdit ? addSubcategory : undefined} onClose={() => setEditing(null)} onSave={save} canEditInvoice={canEdit} onEdit={canEdit ? () => setViewOnly(false) : undefined} />}
    {commentsFor && <OpportunityComments opportunity={commentsFor} request={request} onClose={() => setCommentsFor(null)} />}
    {canEdit && integrationOpen && <OpportunityMailDialog initial={integration} properties={propertyOptions} statuses={data.facets.statuses} contractors={contractorOptions} onAddContractor={addContractor} catalog={catalog} catalogError={catalogError} onRetryCatalog={retryCatalog} onAddSubcategory={canEdit ? addSubcategory : undefined} onClose={() => setIntegrationOpen(false)} onChange={() => setVersion(value => value + 1)} />}
    </div>
    <div id="opportunities-panel-estimate-emails" role="tabpanel" aria-labelledby="opportunities-tab-estimate-emails" tabIndex={0} hidden={activeTab !== 'estimate-emails'}>
      <OpportunityEstimateEmails properties={directoryProperties} loading={directoryLoading} loadFailed={directoryLoadFailed} active={activeTab === 'estimate-emails'} canEdit={canEdit} />
    </div>
    {ximeUpdatesEnabled && <div id="opportunities-panel-xime-updates" role="tabpanel" aria-labelledby="opportunities-tab-xime-updates" tabIndex={0} hidden={activeTab !== 'xime-updates'}>
      <XimeOpportunityUpdates active={activeTab === 'xime-updates'} request={request} onOpenOpportunity={id => {
        setActiveTab('records');
        void openMapOpportunity(id);
      }} />
    </div>}
  </div>;
}
