import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from './api';

type Change = { id: string; userName: string; userEmail: string; fields: string[]; changedAt: string };
type HistoryPage = { entries: Change[]; nextCursor: string | null };

const fieldLabels: Record<string, string> = {
  addressLine1: 'Address', serviceStartDate: 'Service Start', sku: 'SKU', zipCode: 'ZIP Code',
  managementCompanyName: 'Management Company', lifecycleStatus: 'Commercial Status',
  sharepointFolderUrl: 'SharePoint', maintenanceChiefInfo: 'Maintenance Contact', name: 'Property Name',
};

export function PropertyChangeHistory({ propertyId, revision }: { propertyId: string; revision: number }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<HistoryPage | null>(null);
  const [request, setRequest] = useState<{ cursor?: string }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const params = request.cursor ? `?cursor=${encodeURIComponent(request.cursor)}` : '';
    setError(false);
    setLoading(true);
    void apiFetch(`${API_URL}/properties/${encodeURIComponent(propertyId)}/changes${params}`, {
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('Could not load change history.');
      const page: HistoryPage = await response.json();
      if (!controller.signal.aborted) {
        setHistory(current => ({
          entries: request.cursor && current ? [...current.entries, ...page.entries] : page.entries,
          nextCursor: page.nextCursor,
        }));
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [open, propertyId, request]);

  useEffect(() => { setRequest({}); }, [revision]);

  return <details className="property-overview-section property-change-history" onToggle={event => {
    setOpen(event.currentTarget.open);
    if (event.currentTarget.open) setRequest({});
  }}>
    <summary>Change History</summary>
    {open && <>
      {loading && <p role="status">Loading change history…</p>}
      {error && <p role="alert">Could not load change history. <button type="button" className="secondary-button" onClick={() => setRequest({ ...request })}>Retry</button></p>}
      {history && history.entries.length === 0 && !loading && <p>No changes recorded yet.</p>}
      {!!history?.entries.length && <ol>
        {history.entries.map(change => <li key={change.id}>
          <div><strong>{change.userName}</strong><span>{change.userEmail}</span></div>
          <span>{change.fields.map(field => fieldLabels[field] ?? field.replace(/([A-Z])/g, ' $1').replace(/^./, first => first.toUpperCase())).join(', ')}</span>
          <time dateTime={change.changedAt}>{new Date(change.changedAt).toLocaleString('en-US', {
            dateStyle: 'medium', timeStyle: 'short',
          })}</time>
        </li>)}
      </ol>}
      {history?.nextCursor && !error && <button type="button" className="secondary-button" disabled={loading} onClick={() => setRequest({ cursor: history.nextCursor! })}>Load more</button>}
    </>}
  </details>;
}
