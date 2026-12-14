import { useMemo, useState } from 'react';
import { SearchField } from './SearchField';
import { WorkspaceIcon } from './WorkspaceIcon';

export type EstimateEmailProperty = {
  id: string;
  name: string;
  contacts: { isPrimary: boolean; contact: { email: string | null } }[];
};

const pageSize = 25;
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function OpportunityEstimateEmails({ properties, loading, loadFailed }: {
  properties: EstimateEmailProperty[];
  loading: boolean;
  loadFailed: boolean;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const rows = useMemo(() => properties.map(({ id, name, contacts }) => {
    const recipient = contacts.find(contact => contact.isPrimary) ?? contacts[0];
    const address = recipient?.contact.email?.trim() ?? '';
    const email = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address) ? address : null;
    return { id, name, email };
  }).sort((a, b) => a.name.localeCompare(b.name)), [properties]);
  const query = normalize(search.trim());
  const filtered = rows.filter(row => normalize(row.name).includes(query) || (row.email && normalize(row.email).includes(query)));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;

  return <>
    <div className="opportunity-estimate-email-toolbar">
      <SearchField aria-label="Search properties or estimate emails" placeholder="Search property or email" value={search} onChange={event => {
        setSearch(event.target.value);
        setPage(1);
      }} />
    </div>
    <div className="opportunities-table-wrap" aria-busy={loading}>
      <table className="opportunities-table opportunity-estimate-email-table">
        <thead><tr><th scope="col">Property</th><th scope="col">Estimate email</th></tr></thead>
        <tbody>
          {filtered.slice(offset, offset + pageSize).map(({ id, name, email }) => <tr key={id}>
            <td>{name}</td>
            <td>{email
              ? <a href={`mailto:${encodeURIComponent(email).replace('%40', '@')}`}>{email}</a>
              : <span className="opportunity-estimate-email-missing">No email on file</span>}</td>
          </tr>)}
          {!filtered.length && <tr><td colSpan={2} className="opportunities-empty">
            {loading ? 'Loading properties…' : loadFailed ? 'Could not load properties.' : query ? 'No properties match your search.' : 'No properties in the directory.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    {filtered.length > 0 && <footer className="opportunities-pagination">
      <span aria-live="polite">{offset + 1}–{Math.min(offset + pageSize, filtered.length)} of {filtered.length.toLocaleString()} properties</span>
      <button type="button" className="opportunities-icon-action" aria-label="Previous properties" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><WorkspaceIcon name="chevron-left" /></button>
      <button type="button" className="opportunities-icon-action" aria-label="Next properties" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}><WorkspaceIcon name="chevron-right" /></button>
    </footer>}
  </>;
}
