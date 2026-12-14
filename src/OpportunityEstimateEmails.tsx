import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { API_URL, apiFetch } from './api';
import { SearchField } from './SearchField';
import { WorkspaceIcon } from './WorkspaceIcon';

export type EstimateEmailProperty = {
  id: string;
  name: string;
  contacts: { isPrimary: boolean; contact: { email: string | null; firstName?: string | null; lastName?: string | null } }[];
};

type Field = 'names' | 'emails' | 'comment';
type Cell = { propertyId: string; field: Field };
type Edit = Cell & { value: string };
type CellChange = Edit & { expectedValue?: string | null };
type SavedContact = { propertyId: string; emails: string | null; comment: string; recipientNames?: Record<string, string> };

const columns = [
  { field: 'names', label: 'Nombre' },
  { field: 'emails', label: 'Estimate emails' },
  { field: 'comment', label: 'Comentario' },
] as const;
const pageSize = 25;
const contactsUrl = `${API_URL}/opportunities/estimate-contacts`;
const moveClipboardType = 'application/x-bluelife-estimate-cell';
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const cellKey = ({ propertyId, field }: Cell) => `${propertyId}-${field}`;

function defaultEmail(contacts: EstimateEmailProperty['contacts']) {
  const recipient = contacts.find(contact => contact.isPrimary) ?? contacts[0];
  const address = recipient?.contact.email?.trim() ?? '';
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address) ? address : '';
}

async function estimateContacts(init?: RequestInit): Promise<SavedContact[]> {
  const response = await apiFetch(contactsUrl, init);
  if (response.ok) return response.json();
  const body = await response.json().catch(() => null);
  throw new Error(typeof body?.message === 'string' ? body.message : 'Could not save or load estimate contacts.');
}

export function OpportunityEstimateEmails({ properties, loading, loadFailed, active, canEdit }: {
  properties: EstimateEmailProperty[];
  loading: boolean;
  loadFailed: boolean;
  active: boolean;
  canEdit: boolean;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [contacts, setContacts] = useState<Map<string, SavedContact> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [status, setStatus] = useState('');
  const [selection, setSelection] = useState<Cell | null>(null);
  const [editing, setEditing] = useState<Edit | null>(null);
  const [nameDraft, setNameDraft] = useState<{ propertyId: string; values: Record<string, string> } | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const cut = useRef<(Edit & { token: string; expectedValue: string | null; recipientNames?: Record<string, string> }) | null>(null);
  const cells = useRef(new Map<string, HTMLTableCellElement>());
  const editor = useRef<HTMLTextAreaElement>(null);
  const firstNameInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const didLoad = contacts !== null;
  const editable = canEdit && didLoad && !refreshing && !loadError;
  const activeNameProperty = nameDraft?.propertyId;

  useLayoutEffect(() => {
    if (activeNameProperty) firstNameInput.current?.focus();
  }, [activeNameProperty]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoadError('');
    setRefreshing(true);
    void estimateContacts({ signal: controller.signal })
      .then(entries => { if (!controller.signal.aborted) setContacts(new Map(entries.map(entry => [entry.propertyId, entry]))); })
      .catch(() => { if (!controller.signal.aborted) setLoadError('Could not load saved estimate contacts.'); })
      .finally(() => { if (!controller.signal.aborted) setRefreshing(false); });
    return () => controller.abort();
  }, [active, attempt]);

  const rows = useMemo(() => properties.map(({ id, name, contacts: propertyContacts }) => {
    const saved = contacts?.get(id);
    const emails = saved?.emails ?? defaultEmail(propertyContacts);
    const contactNames = new Map(propertyContacts.map(({ contact }) => [
      contact.email?.trim().toLowerCase(), [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim(),
    ]));
    const recipients = emails.split('\n').filter(Boolean).map(email => ({
      email,
      name: saved?.recipientNames?.[email.toLowerCase()] ?? contactNames.get(email.toLowerCase()) ?? '',
    }));
    return { id, name, emails, recipients, names: recipients.map(recipient => recipient.name).join('\n'), comment: saved?.comment ?? '' };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), [contacts, properties]);
  const query = normalize(search.trim());
  const filtered = rows.filter(row => normalize(`${row.name} ${row.names} ${row.emails} ${row.comment}`).includes(query));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;
  const visible = filtered.slice(offset, offset + pageSize);
  const selected = visible.some(row => row.id === selection?.propertyId) ? selection : { propertyId: visible[0]?.id, field: 'emails' };

  function focusCell(cell: Cell) {
    const rowIndex = filtered.findIndex(row => row.id === cell.propertyId);
    if (rowIndex < 0) return;
    setSelection(cell);
    setPage(Math.floor(rowIndex / pageSize) + 1);
    requestAnimationFrame(() => (cells.current.get(cellKey(cell)) ?? searchInput.current)?.focus());
  }

  function move(cell: Cell, key: string, reverse = false) {
    const row = filtered.findIndex(item => item.id === cell.propertyId);
    const column = columns.findIndex(({ field }) => field === cell.field);
    if (key === 'Tab') {
      const index = row * columns.length + column + (reverse ? -1 : 1);
      const target = filtered[Math.floor(index / columns.length)];
      if (!target) return false;
      focusCell({ propertyId: target.id, field: columns[index % columns.length].field });
      return true;
    }
    const nextRow = key === 'ArrowUp' ? row - 1 : key === 'ArrowDown' || key === 'Enter' ? row + 1 : row;
    const nextColumn = key === 'ArrowLeft' ? Math.max(0, column - 1) : key === 'ArrowRight' ? Math.min(columns.length - 1, column + 1) : column;
    if (!filtered[nextRow]) return false;
    focusCell({ propertyId: filtered[nextRow].id, field: columns[nextColumn].field });
    return true;
  }

  function startEdit(cell: Cell, value: string) {
    if (!editable || savingRef.current || nameDraft) return;
    setSelection(cell);
    setSaveError('');
    if (cell.field === 'names') {
      const recipients = rows.find(row => row.id === cell.propertyId)?.recipients;
      if (!recipients?.length) return;
      setNameDraft({ propertyId: cell.propertyId, values: Object.fromEntries(recipients.map(recipient => [recipient.email, recipient.name])) });
      return;
    }
    setEditing({ ...cell, value });
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(value.length, value.length);
    });
  }

  async function save(cellsToSave: CellChange[]) {
    if (!editable || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    setStatus('');
    try {
      const saved = await estimateContacts({
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cells: cellsToSave }),
      });
      setContacts(current => new Map([...(current ?? []), ...saved.map(entry => [entry.propertyId, entry] as const)]));
      setStatus('Changes saved.');
      return true;
    } catch (error) {
      setSaveError((error as Error).message);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function finishEdit(edit: Edit, previous: string, key?: string, reverse = false) {
    if (savingRef.current) return;
    if (edit.value !== previous && !(await save([edit]))) return;
    setEditing(null);
    if (key) {
      if (!move(edit, key, reverse)) focusCell(edit);
    }
  }

  function closeNameEditor(cell: Cell) {
    setNameDraft(null);
    setSaveError('');
    focusCell(cell);
  }

  async function saveNames(cell: Cell) {
    if (!nameDraft) return;
    const recipients = rows.find(row => row.id === cell.propertyId)?.recipients ?? [];
    const names = Object.fromEntries(recipients
      .filter(({ email, name }) => (nameDraft.values[email] ?? '').trim() !== name)
      .map(({ email }) => [email, nameDraft.values[email] ?? '']));
    if (!Object.keys(names).length || await save([{ ...cell, value: JSON.stringify(names) }])) closeNameEditor(cell);
  }

  function handleKey(event: KeyboardEvent<HTMLTableCellElement>, cell: Cell, value: string) {
    if (event.target !== event.currentTarget) return;
    if (event.key.startsWith('Arrow') || event.key === 'Tab') {
      const moved = move(cell, event.key, event.shiftKey);
      if (moved || event.key !== 'Tab') event.preventDefault();
      return;
    }
    if (event.key === 'Escape') {
      cut.current = null;
      setStatus('');
      return;
    }
    if (!editable || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (cell.field === 'names') {
        const recipients = rows.find(row => row.id === cell.propertyId)?.recipients ?? [];
        if (recipients.some(recipient => recipient.name)) {
          void save([{ ...cell, value: JSON.stringify(Object.fromEntries(recipients.map(({ email }) => [email, '']))) }]);
        }
        return;
      }
      if (value) void save([{ ...cell, value: '' }]);
    } else if (event.key === 'Enter' || event.key === 'F2' || event.key.length === 1) {
      event.preventDefault();
      startEdit(cell, event.key.length === 1 ? event.key : value);
    }
  }

  function copy(event: ClipboardEvent<HTMLTableCellElement>, cell: Cell, value: string, isCut: boolean) {
    if (event.target !== event.currentTarget || (isCut && (!editable || cell.field === 'names'))) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', value);
    cut.current = null;
    if (isCut && value) {
      const token = cellKey(cell);
      event.clipboardData.setData(moveClipboardType, token);
      const saved = contacts?.get(cell.propertyId);
      const expectedValue = cell.field === 'emails' ? saved?.emails ?? null : saved?.comment ?? '';
      const recipients = cell.field === 'emails' ? rows.find(row => row.id === cell.propertyId)?.recipients : undefined;
      const recipientNames = recipients ? Object.fromEntries(recipients.filter(recipient => recipient.name).map(({ email, name }) => [email, name])) : undefined;
      cut.current = { ...cell, value, token, expectedValue, recipientNames };
      setStatus('Choose another cell in the same column and paste to move the value.');
    }
  }

  async function paste(event: ClipboardEvent<HTMLTableCellElement>, cell: Cell) {
    if (event.target !== event.currentTarget || !editable || cell.field === 'names') return;
    event.preventDefault();
    const value = event.clipboardData.getData('text/plain').replace(/\r\n/g, '\n');
    if (!value) return;
    const source = cut.current;
    if (source && event.clipboardData.getData(moveClipboardType) === source.token && value === source.value) {
      if (cell.field !== source.field) {
        setSaveError('Move values within the same column.');
        return;
      }
      if (cell.propertyId === source.propertyId) return;
      if (await save([
        { ...cell, value },
        ...(source.recipientNames && Object.keys(source.recipientNames).length
          ? [{ ...cell, field: 'names' as const, value: JSON.stringify(source.recipientNames) }]
          : []),
        { propertyId: source.propertyId, field: source.field, value: '', expectedValue: source.expectedValue },
      ])) cut.current = null;
      return;
    }
    await save([{ ...cell, value }]);
  }

  return <>
    <div className="opportunity-estimate-email-toolbar">
      <SearchField ref={searchInput} aria-label="Search by property, name, email or comment" placeholder="Search property, name, email or comment" value={search} onChange={event => {
        setSearch(event.target.value);
        setPage(1);
      }} />
    </div>
    {editable && <p id="estimate-contact-grid-help" className="estimate-contact-grid-help">Use the arrow keys to move, Enter to edit, or Delete to clear. Cut and paste to move a value within a column.</p>}
    {loadError && <p className="opportunities-message opportunities-error" role="alert">{loadError}<button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {saveError && <p className="opportunities-message opportunities-error" role="alert">{saveError}</p>}
    <div className="opportunities-table-wrap" aria-busy={loading || (active && (refreshing || (!didLoad && !loadError)))}>
      <table role="grid" aria-label="Estimate contacts" aria-describedby={editable ? 'estimate-contact-grid-help' : undefined} aria-readonly={!editable} className="opportunities-table opportunity-estimate-email-table">
        <thead><tr><th scope="col">Property</th>{columns.map(({ field, label }) => <th scope="col" key={field}>{label}</th>)}</tr></thead>
        <tbody>
          {visible.map(row => <tr key={row.id}>
            <th scope="row">{row.name}</th>
            {columns.map(({ field, label }) => {
              const cell = { propertyId: row.id, field };
              const key = cellKey(cell);
              const value = row[field];
              const isSelected = selected?.propertyId === row.id && selected.field === field;
              const edit = editing && cellKey(editing) === key ? editing : null;
              const names = field === 'names' && nameDraft?.propertyId === row.id ? nameDraft : null;
              return <td key={field} role="gridcell" tabIndex={isSelected ? 0 : -1} aria-selected={isSelected}
                ref={element => { if (element) cells.current.set(key, element); else cells.current.delete(key); }}
                onFocus={() => setSelection(cell)}
                onClick={event => { if (event.target === event.currentTarget || (!edit && !names)) event.currentTarget.focus(); }}
                onDoubleClick={() => { if (!edit && !names) startEdit(cell, value); }}
                onKeyDown={event => handleKey(event, cell, value)}
                onCopy={event => copy(event, cell, value, false)}
                onCut={event => copy(event, cell, value, true)}
                onPaste={event => void paste(event, cell)}
              >
                {names ? <form className="estimate-recipient-names" onSubmit={event => { event.preventDefault(); void saveNames(cell); }} onKeyDown={event => {
                  if (event.key === 'Escape' && !savingRef.current) {
                    event.preventDefault();
                    closeNameEditor(cell);
                  }
                }}>
                  {row.recipients.map(({ email }, index) => <label key={email}>
                    <span>{email}</span>
                    <input ref={index === 0 ? firstNameInput : undefined} aria-label={`Nombre — ${email}`} value={names.values[email] ?? ''} maxLength={200} readOnly={saving}
                      onChange={event => setNameDraft({ ...names, values: { ...names.values, [email]: event.target.value } })} />
                  </label>)}
                  <div className="estimate-recipient-name-actions">
                    <button type="submit" className="opportunities-button opportunities-button-primary" disabled={saving}>Save</button>
                    <button type="button" className="opportunities-button opportunities-button-secondary" disabled={saving} onClick={() => closeNameEditor(cell)}>Cancel</button>
                  </div>
                </form> : edit ? <textarea ref={editor} aria-label={`${label} for ${row.name}`} placeholder={field === 'emails' ? 'Separate emails with commas or new lines' : undefined} value={edit.value} rows={3} maxLength={5000} readOnly={saving}
                  onChange={event => setEditing({ ...edit, value: event.target.value })}
                  onBlur={() => void finishEdit(edit, value)}
                  onKeyDown={event => {
                    if (savingRef.current) return;
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      setEditing(null);
                      setSaveError('');
                      focusCell(cell);
                    } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
                      event.preventDefault();
                      void finishEdit(edit, value, event.key, event.shiftKey);
                    }
                  }}
                /> : <div className="estimate-contact-cell-value">
                  {field === 'names' && row.recipients.length ? <span className="estimate-recipient-name-list">
                    {row.recipients.map(recipient => <span key={recipient.email} title={recipient.email} className={recipient.name ? undefined : 'opportunity-estimate-email-missing'}>{recipient.name || 'No name on file'}</span>)}
                  </span> : <span className={value ? 'estimate-contact-value' : 'opportunity-estimate-email-missing'}>{value || (field === 'emails' ? 'No email on file' : '')}</span>}
                  {editable && (field !== 'names' || row.recipients.length > 0) && <button type="button" className="estimate-contact-edit" tabIndex={-1} aria-label={`Edit ${label} for ${row.name}`} onClick={event => {
                    event.stopPropagation();
                    startEdit(cell, value);
                  }}><WorkspaceIcon name="edit" /></button>}
                </div>}
              </td>;
            })}
          </tr>)}
          {!visible.length && <tr><td colSpan={columns.length + 1} className="opportunities-empty">
            {loading ? 'Loading properties…' : loadFailed ? 'Could not load properties.' : query ? 'No properties match your search.' : 'No properties in the directory.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="opportunities-pagination">
      <span className="estimate-contact-save-status" role="status">{saving ? 'Saving…' : status}</span>
      {filtered.length > 0 && <>
        <span>{offset + 1}–{Math.min(offset + pageSize, filtered.length)} of {filtered.length.toLocaleString()} properties</span>
        <button type="button" className="opportunities-icon-action" aria-label="Previous properties" disabled={currentPage <= 1 || saving} onClick={() => setPage(currentPage - 1)}><WorkspaceIcon name="chevron-left" /></button>
        <button type="button" className="opportunities-icon-action" aria-label="Next properties" disabled={currentPage >= totalPages || saving} onClick={() => setPage(currentPage + 1)}><WorkspaceIcon name="chevron-right" /></button>
      </>}
    </footer>
  </>;
}
