import { useEffect, useId, useState } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';

type Revision = {
  id: string;
  opportunityId: string;
  propertyName: string;
  estimateNumber: string | null;
  receivedAt: string;
  description: string;
  unread: boolean;
};
type Revisions = { items: Revision[]; unreadCount: number };
const endpoint = '/estimate-revisions';

export function OpportunityEstimateAlerts({ request, onOpenOpportunity }: {
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
  onOpenOpportunity: (id: string) => void;
}) {
  const id = useId();
  const [data, setData] = useState<Revisions | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let controller: AbortController;
    function load() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      void request<Revisions>(endpoint, { signal: current.signal })
        .then(result => { if (!current.signal.aborted) { setData(result); setLoadError(''); } })
        .catch((failure: Error) => { if (!current.signal.aborted) setLoadError(failure.message); });
    }
    load();
    const timer = window.setInterval(load, 30000);
    window.addEventListener('focus', load);
    return () => { controller?.abort(); window.clearInterval(timer); window.removeEventListener('focus', load); };
  }, [request, version]);

  async function markRead(item?: Revision) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!item || item.unread) {
        const path = item ? `${endpoint}/${encodeURIComponent(item.id)}/read` : `${endpoint}/read`;
        await request(path, { method: 'PATCH' });
        setVersion(value => value + 1);
      }
      if (item) { setOpen(false); onOpenOpportunity(item.opportunityId); }
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  const unread = data?.unreadCount ?? 0;
  return <div className="opportunities-estimate-alerts" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); }
  }}>
    <button type="button" className="opportunities-button opportunities-button-secondary opportunities-estimate-bell"
      aria-label={unread ? `Estimate updates, ${unread} unread` : 'Estimate updates'} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { if (!open) setVersion(value => value + 1); setOpen(!open); }}>
      <WorkspaceIcon name="bell" />
      {unread > 0 && <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <section id={id} className="opportunities-estimate-alerts-panel" aria-label="Estimate updates">
      <header><h2>Estimate updates</h2>
        {unread > 0 && <button type="button" className="opportunities-text-action" disabled={busy} onClick={() => void markRead()}>Mark all as read</button>}
      </header>
      {(error || loadError) && <p className="opportunities-error" role="alert">{error || loadError}</p>}
      {data?.items.length ? <ul>
        {data.items.map(item => <li key={item.id}>
          <button type="button" className={item.unread ? 'opportunities-alert-unread' : ''} disabled={busy} onClick={() => void markRead(item)}>
            <strong>{item.estimateNumber ? `Estimate #${item.estimateNumber}` : 'Estimate'} · {item.propertyName}</strong>
            <span>{item.description}</span>
            <small>{item.unread ? 'Unread · ' : ''}{new Date(item.receivedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</small>
          </button>
        </li>)}
      </ul> : !loadError && <p role="status">{data ? 'No estimate updates yet.' : 'Loading estimate updates…'}</p>}
    </section>}
  </div>;
}
