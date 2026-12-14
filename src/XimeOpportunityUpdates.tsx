import { useEffect, useState, type ReactNode } from 'react';
import { opportunityRequest as request } from './OpportunitiesPage';
import { SearchField } from './SearchField';
import { WorkspaceIcon } from './WorkspaceIcon';
import './XimeOpportunityUpdates.css';

type UpdateBase = {
  id: string;
  propertyName: string;
  reviewedAt: string | null;
  createdAt: string;
};
type Update = UpdateBase & ({
  opportunityId: string;
  estimateNumber: string | null;
  previousEmails: string;
  newEmail: string;
  newName: string | null;
  opportunity?: { deletedAt: string | null };
} | {
  activityId: string;
  propertyId: string;
  proposalName: string | null;
});

type Result = { items: Update[]; total: number; page: number; pageSize: number; pending: number };
type Status = 'pending' | 'reviewed';
const updateViews = [
  ['proposals', 'Proposal approvals'],
  ['mismatches', 'Email mismatches'],
  ['history', 'Email change history'],
] as const;
type UpdateKind = (typeof updateViews)[number][0];
const endpoint = '/xime-updates';
const localDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short',
});

export function XimeUpdatesPage({ sidebar, onOpenOpportunity, onOpenProposal }: {
  sidebar: ReactNode;
  onOpenOpportunity: (id: string) => void;
  onOpenProposal: (propertyId: string, activityId: string) => void;
}) {
  return <div className="page app-page opportunities-page">{sidebar}
    <header className="area-page-header opportunities-header">
      <div><h1>Updates</h1><p>Review Commercial proposal approvals and estimate approver email discrepancies.</p></div>
    </header>
    <XimeOpportunityUpdates onOpenOpportunity={onOpenOpportunity} onOpenProposal={onOpenProposal} />
  </div>;
}

function XimeOpportunityUpdates({ onOpenOpportunity, onOpenProposal }: {
  onOpenOpportunity: (id: string) => void;
  onOpenProposal: (propertyId: string, activityId: string) => void;
}) {
  const [kind, setKind] = useState<UpdateKind>('proposals');
  const [status, setStatus] = useState<Status>('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = new URLSearchParams({ kind, status, search: search.trim(), page: String(page) }).toString();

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
      const id = encodeURIComponent(item.id);
      await request(kind === 'history' ? `${endpoint}/${id}/review` : `${endpoint}/review/${id}`, {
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
    <div className="xime-updates-filters xime-updates-views" role="group" aria-label="Update type">
      {updateViews.map(([value, label]) => <button key={value} type="button" className="opportunities-button opportunities-button-secondary"
        disabled={busy} aria-pressed={kind === value} onClick={() => {
          if (kind === value) return;
          setResult(null);
          setKind(value);
          setStatus('pending');
          setSearch('');
          setPage(1);
        }}>{label}</button>)}
    </div>
    <div className="xime-updates-toolbar">
      <SearchField aria-label="Search updates" placeholder={kind === 'proposals' ? 'Search property or proposal' : 'Search property, estimate, or email'} value={search} onChange={event => {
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
        <thead><tr><th scope="col">{kind === 'proposals' ? 'Property and proposal' : 'Property and estimate'}</th>
          {kind !== 'proposals' && <><th scope="col">{kind === 'history' ? 'Previous email' : 'Estimate Emails'}</th><th scope="col">Approved By email</th></>}
          <th scope="col">{kind === 'history' ? 'Change date' : kind === 'proposals' ? 'Approved on' : 'Opportunity date'}</th><th scope="col">Review</th></tr></thead>
        <tbody>
          {result?.items.map(item => <tr key={item.id}>
            {'activityId' in item ? <td>
              <button type="button" className="opportunity-text-button opportunity-property-name" onClick={() => onOpenProposal(item.propertyId, item.activityId)}>{item.propertyName}</button>
              {item.proposalName && <small>{item.proposalName}</small>}
            </td> : <>
              <td>{item.opportunity?.deletedAt ? <strong>{item.propertyName}</strong>
                : <button type="button" className="opportunity-text-button opportunity-property-name" onClick={() => onOpenOpportunity(item.opportunityId)}>{item.propertyName}</button>}
                {item.estimateNumber && <small>Estimate #{item.estimateNumber}</small>}</td>
              <td className="xime-previous-emails">{item.previousEmails || 'No email on file'}</td>
              <td><strong>{item.newEmail}</strong>{item.newName && <small>{item.newName}</small>}</td>
            </>}
            <td>{localDate.format(new Date(item.createdAt))}</td>
            <td><button type="button" className="opportunities-button opportunities-button-secondary" disabled={busy || loading} onClick={() => void toggleReview(item)}>
              <WorkspaceIcon name={item.reviewedAt ? 'refresh' : 'check'} />{item.reviewedAt ? 'Reopen' : 'Mark reviewed'}
            </button></td>
          </tr>)}
          {!result?.items.length && <tr><td className="opportunities-empty" colSpan={kind === 'proposals' ? 3 : 5}>{loading ? 'Loading updates…' : error ? 'Could not load updates.' : 'No updates in this view.'}</td></tr>}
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
