import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API_URL, apiFetch } from './api';
import { WorkspaceIcon } from './WorkspaceIcon';
import './PropertyRegistrationAlerts.css';

type Alert = {
  createdBy: string;
  createdAt: string;
  property: {
    id: string;
    name: string;
    sku: string | null;
    addressLine1: string | null;
    city: string | null;
    state: string | null;
    zipCode: string | null;
  };
};
type Inbox = { enabled: boolean; items: Alert[] };
const endpoint = `${API_URL}/properties/registration-alerts`;
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });

export function PropertyRegistrationAlerts({ onOpenProperty }: { onOpenProperty: (id: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [completionError, setCompletionError] = useState(false);
  const [completing, setCompleting] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const disabled = inbox?.enabled === false;

  useEffect(() => {
    if (disabled) return;
    let request: AbortController | undefined;
    function load() {
      request?.abort();
      const current = new AbortController();
      request = current;
      void (async () => {
        try {
          const response = await apiFetch(endpoint, { signal: current.signal, cache: 'no-store' });
          if (!response.ok) throw new Error('Unable to load property alerts');
          const result: Inbox = await response.json();
          if (current.signal.aborted) return;
          setInbox(result);
          setLoadError(false);
        } catch {
          if (!current.signal.aborted) setLoadError(true);
        }
      })();
    }
    load();
    const timer = window.setInterval(load, 30_000);
    window.addEventListener('focus', load);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [disabled, revision]);

  async function complete(propertyId: string) {
    if (completing) return;
    setCompleting(propertyId);
    setCompletionError(false);
    try {
      const response = await apiFetch(`${endpoint}/${encodeURIComponent(propertyId)}/complete`, { method: 'PATCH' });
      if (!response.ok) throw new Error('Unable to complete property alert');
      setInbox(current => current && { ...current, items: current.items.filter(item => item.property.id !== propertyId) });
      setRevision(value => value + 1);
    } catch {
      setCompletionError(true);
    } finally {
      setCompleting(null);
    }
  }

  if (!inbox?.enabled) return null;
  const count = inbox.items.length;
  return <>
    <button type="button" className="property-registration-trigger" aria-haspopup="dialog" onClick={() => {
      setCompletionError(false);
      setRevision(value => value + 1);
      dialog.current?.showModal();
    }}>
      <span aria-hidden="true"><WorkspaceIcon name="bell" /></span>
      Property alerts
      {count > 0 && <strong aria-label={`${count} pending`}>{count}</strong>}
    </button>
    {createPortal(
      <dialog ref={dialog} className="property-registration-dialog" aria-labelledby="property-registration-title">
        <header>
          <h2 id="property-registration-title">New property alerts</h2>
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>Close</button>
        </header>
        <p>Mark each property as registered after adding it to the other platforms.</p>
        {(loadError || completionError) && <p role="alert" className="property-registration-error">{completionError
          ? 'Could not mark the property as registered. Try again.' : 'Could not refresh property alerts.'}</p>}
        {count ? <ul>
          {inbox.items.map(({ createdBy, createdAt, property }) => {
            const address = [property.addressLine1, property.city, [property.state, property.zipCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
            return <li key={property.id}>
              <div>
                <button className="property-registration-link" type="button" onClick={() => {
                  dialog.current?.close();
                  onOpenProperty(property.id);
                }}>{property.name}</button>
                {address && <p>{address}</p>}
                {property.sku && <p>SKU {property.sku}</p>}
                <small>{dateFormat.format(new Date(createdAt))} · {createdBy}</small>
              </div>
              <button type="button" className="secondary-button" disabled={completing !== null} onClick={() => void complete(property.id)}>
                {completing === property.id ? 'Saving…' : 'Mark as registered'}
              </button>
            </li>;
          })}
        </ul> : !loadError && <p role="status">No properties pending registration.</p>}
      </dialog>,
      document.body,
    )}
  </>;
}
