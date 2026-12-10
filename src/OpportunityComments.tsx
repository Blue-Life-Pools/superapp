import { useEffect, useState, type FormEvent } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';

type Comment = { id: string; authorName: string; body: string; createdAt: string };
type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

export function OpportunityComments({ opportunity, request, onClose }: { opportunity: { id: string; propertyName: string | null; estimateNumber: string | null }; request: Request; onClose: () => void }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { void request<Comment[]>(`/${encodeURIComponent(opportunity.id)}/comments`).then(setComments).catch(failure => setError((failure as Error).message)).finally(() => setLoading(false)); }, [opportunity.id, request]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const saved = await request<Comment>(`/${encodeURIComponent(opportunity.id)}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) });
      setComments(current => [...current, saved]); setBody('');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop"><section className="property-modal opportunity-editor opportunity-comments" role="dialog" aria-modal="true" aria-labelledby="opportunity-comments-title">
    <header className="opportunities-dialog-heading"><div><span>SHARED WORKSPACE</span><h2 id="opportunity-comments-title">Comments</h2><p>{opportunity.propertyName || 'Opportunity'}{opportunity.estimateNumber ? ` · Estimate #${opportunity.estimateNumber}` : ''}</p></div><button type="button" aria-label="Close comments" disabled={busy} onClick={onClose}><WorkspaceIcon name="close" /></button></header>
    {error && <p className="opportunities-message opportunities-error" role="alert">{error}</p>}
    <div className="opportunity-comments-list">{loading ? <p className="opportunity-comments-empty">Loading comments…</p> : comments.length ? comments.map(comment => <article key={comment.id}><div><strong>{comment.authorName}</strong><time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</time></div><p>{comment.body}</p></article>) : <p className="opportunity-comments-empty">No comments yet. Add the first update for this opportunity.</p>}</div>
    <form className="opportunity-comments-form" onSubmit={event => void save(event)}><label htmlFor="opportunity-comment-body">Add a comment<textarea id="opportunity-comment-body" maxLength={2000} placeholder="Share an update, question or follow-up…" value={body} disabled={busy} onChange={event => setBody(event.target.value)} /></label><div className="opportunities-dialog-actions"><button type="button" className="opportunities-button opportunities-button-secondary" disabled={busy} onClick={onClose}>Close</button><button type="submit" className="opportunities-button opportunities-button-primary" disabled={busy || !body.trim()}><WorkspaceIcon name="plus" />{busy ? 'Saving…' : 'Add comment'}</button></div></form>
  </section></div>;
}
