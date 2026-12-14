import { useEffect, useState, type ReactNode } from 'react';
import { opportunityRequest as request } from './OpportunitiesPage';
import { SearchField } from './SearchField';
import { WorkspaceIcon } from './WorkspaceIcon';
import './XimeOpportunityUpdates.css';

type Update = {
  id: string;
  opportunityId: string;
  propertyName: string;
  estimateNumber: string | null;
  previousEmails: string;
  newEmail: string;
  newName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  opportunity: { deletedAt: string | null };
};

type Result = { items: Update[]; total: number; page: number; pageSize: number; pending: number };
type Status = 'pending' | 'reviewed';
const endpoint = '/xime-updates';
const localDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short',
});

export function XimeUpdatesPage({ sidebar, onOpenOpportunity }: {
  sidebar: ReactNode;
  onOpenOpportunity: (id: string) => void;
}) {
  return <div className="page app-page opportunities-page">{sidebar}
    <header className="area-page-header opportunities-header">
      <div><span className="area-eyebrow">ESTIMATE APPROVALS</span><h1>Updates</h1><p>Review changes to estimate approver email addresses.</p></div>
    </header>
    <XimeOpportunityUpdates onOpenOpportunity={onOpenOpportunity} />
  </div>;
}

function XimeOpportunityUpdates({ onOpenOpportunity }: { onOpenOpportunity: (id: string) => void }) {
  const [status, setStatus] = useState<Status>('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = new URLSearchParams({ status, search: search.trim(), page: String(page) }).toString();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => {
      void request<Result>(`${endpoint}?${query}`, { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) setResult(data); })
        .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 140);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, version]);

  async function toggleReview(item: Update) {
    if (busy || loading) return;
    setBusy(true);
    setError('');
    try {
      await request(`${endpoint}/${encodeURIComponent(item.id)}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewed: !item.reviewedAt }),
      });
      setVersion(value => value + 1);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function changeStatus(next: Status) {
    setStatus(next);
    setPage(1);
  }

  return <div className="xime-updates">
    <div className="xime-updates-toolbar">
      <SearchField aria-label="Search updates by property, estimate, or email" placeholder="Search property, estimate, or email" value={search} onChange={event => {
        setSearch(event.target.value);
        setPage(1);
      }} />
      <div className="xime-updates-filters" aria-label="Review status">
        <button type="button" className="opportunities-button opportunities-button-secondary" aria-pressed={status === 'pending'} onClick={() => changeStatus('pending')}>
          Pending {result?.pending != null && <span>{result.pending}</span>}
        </button>
        <button type="button" className="opportunities-button opportunities-button-secondary" aria-pressed={status === 'reviewed'} onClick={() => changeStatus('reviewed')}>Reviewed</button>
      </div>
    </div>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}<button type="button" onClick={() => setVersion(value => value + 1)}>Retry</button></p>}
    <div className="opportunities-table-wrap" aria-busy={loading}>
      <table className="opportunities-table xime-updates-table">
        <thead><tr><th scope="col">Property and estimate</th><th scope="col">Previous email</th><th scope="col">Approved By email</th><th scope="col">Change date</th><th scope="col">Review</th></tr></thead>
        <tbody>
          {result?.items.map(item => <tr key={item.id}>
            <td>{item.opportunity.deletedAt ? <strong>{item.propertyName}</strong>
              : <button type="button" className="opportunity-text-button opportunity-property-name" onClick={() => onOpenOpportunity(item.opportunityId)}>{item.propertyName}</button>}
              {item.estimateNumber && <small>Estimate #{item.estimateNumber}</small>}</td>
            <td className="xime-previous-emails">{item.previousEmails}</td>
            <td><strong>{item.newEmail}</strong>{item.newName && <small>{item.newName}</small>}</td>
            <td>{localDate.format(new Date(item.createdAt))}</td>
            <td><button type="button" className="opportunities-button opportunities-button-secondary" disabled={busy || loading} onClick={() => void toggleReview(item)}>
              <WorkspaceIcon name={item.reviewedAt ? 'refresh' : 'check'} />{item.reviewedAt ? 'Reopen' : 'Mark reviewed'}
            </button></td>
          </tr>)}
          {!result?.items.length && <tr><td className="opportunities-empty" colSpan={5}>{loading ? 'Loading updates…' : error ? 'Could not load updates.' : 'No updates in this view.'}</td></tr>}
        </tbody>
      </table>
    </div>
    {result && result.total > result.pageSize && <footer className="opportunities-pagination">
      <span>{(result.page - 1) * result.pageSize + 1}–{Math.min(result.page * result.pageSize, result.total)} of {result.total}</span>
      <button type="button" className="opportunities-icon-action" aria-label="Previous page" disabled={loading || result.page <= 1} onClick={() => setPage(result.page - 1)}><WorkspaceIcon name="chevron-left" /></button>
      <button type="button" className="opportunities-icon-action" aria-label="Next page" disabled={loading || result.page * result.pageSize >= result.total} onClick={() => setPage(result.page + 1)}><WorkspaceIcon name="chevron-right" /></button>
    </footer>}
  </div>;
}
