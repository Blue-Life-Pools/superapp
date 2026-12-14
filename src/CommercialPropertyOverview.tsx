import { useState, type FormEvent, type ReactNode } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';
import { PropertyEstimateApprovers } from './PropertyEstimateApprovers';
import { PropertyCardEditButton } from './PropertyCardEditButton';

export type PropertyOverviewSection = 'journey' | 'information' | 'address' | 'contacts' | 'waterBodies' | 'sharepoint';

type OverviewProperty = {
  id: string;
  sku?: string | null;
  propertyType: string | null; segment: string | null; leadSource: string | null; lifecycleStatus: string;
  managementCompany: { name: string } | null;
  addressLine1: string | null; city: string | null; county: string | null; state: string | null; zipCode: string | null;
  sharepointFolderUrl: string | null;
  contacts: Array<{ id: string; role: string | null; isPrimary: boolean; contact: { firstName: string | null; lastName: string | null; email: string | null; phone: string | null } }>;
  waterBodies: Array<{ id: string; name: string; type: string; size: string | null; gallons: number | null }>;
};

export function CommercialPropertyOverview({ property, serviceStart, defaultSku, formatLabel, editor, onEdit, onSaveSku, onRetrySharePoint, creatingSharePoint }: {
  property: OverviewProperty; serviceStart: string; defaultSku: string;
  formatLabel: (value: string | null) => string;
  editor: { section: PropertyOverviewSection; content: ReactNode } | null;
  onEdit: (section: PropertyOverviewSection) => void; onSaveSku: (sku: string | null) => Promise<void>;
  onRetrySharePoint: () => void; creatingSharePoint: boolean;
}) {
  const [skuDraft, setSkuDraft] = useState<string | null>(null);
  const [savingSku, setSavingSku] = useState(false);
  const [skuSaveFailed, setSkuSaveFailed] = useState(false);

  async function saveSku(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (skuDraft === null || savingSku) return;

    setSavingSku(true);
    setSkuSaveFailed(false);
    try {
      await onSaveSku(skuDraft.trim() || null);
      setSkuDraft(null);
    } catch {
      setSkuSaveFailed(true);
    } finally {
      setSavingSku(false);
    }
  }

  const status = property.lifecycleStatus === 'INACTIVE' ? 'Inactive' : property.lifecycleStatus === 'CLIENT' ? 'Client' : 'Lead';
  const fields = [
    { label: 'Property Type', value: formatLabel(property.propertyType), icon: 'home' },
    { label: 'Lead Source', value: formatLabel(property.leadSource), icon: 'tag' },
    { label: 'Segment', value: formatLabel(property.segment), icon: 'layers' },
    { label: 'Commercial Status', value: status, icon: 'users', status: true },
    { label: 'Service Start', value: serviceStart, icon: 'calendar' },
    { label: 'Management Company', value: property.managementCompany?.name || '—', icon: 'properties' },
  ] as const;
  const address = [
    { label: 'Address', value: property.addressLine1, icon: 'pin' },
    { label: 'City', value: property.city, icon: 'properties' },
    { label: 'County', value: property.county, icon: 'map' },
    { label: 'State / ZIP', value: [property.state, property.zipCode].filter(Boolean).join(' '), icon: 'pin' },
  ] as const;
  const editButton = (section: PropertyOverviewSection, label: string) => editor?.section === section
    ? null
    : <PropertyCardEditButton label={`Edit ${label}`} onClick={() => onEdit(section)} disabled={Boolean(editor)} />;
  return <section className="property-overview-layout" aria-label="General information">
    <article className="property-overview-section property-information-section">
      <div className="property-overview-heading"><h2><WorkspaceIcon name="info" />Property Information</h2>{editButton('information', 'property information')}</div>
      {editor?.section === 'information' ? editor.content : <dl className="property-overview-fields">
        {fields.map((field) => <div key={field.label}><dt><WorkspaceIcon name={field.icon} /><span>{field.label}</span></dt><dd>{'status' in field ? <span className={`lifecycle-badge lifecycle-${property.lifecycleStatus.toLowerCase()}`}>{field.value}</span> : field.value}</dd></div>)}
        <div className="property-overview-sku">
          <dt><WorkspaceIcon name="tag" /><span>SKU</span></dt>
          <dd>
            {skuDraft === null ? (
              <div className="property-sku-actions">
                <span>{property.sku ?? defaultSku}</span>
                <button type="button" className="property-overview-edit" disabled={Boolean(property.sku)} onClick={() => setSkuDraft(property.sku ?? '')}>
                  {property.sku ? 'Edit SKU' : 'Assign SKU'}
                </button>
              </div>
            ) : (
              <form onSubmit={saveSku}>
                <div className="property-sku-actions">
                  <input
                    aria-label="SKU"
                    placeholder={defaultSku}
                    maxLength={100}
                    value={skuDraft}
                    onChange={(event) => setSkuDraft(event.target.value)}
                    disabled={savingSku}
                    autoFocus
                  />
                  <button type="submit" className="primary-button" disabled={savingSku}>
                    {savingSku ? 'Saving…' : 'Save SKU'}
                  </button>
                  <button type="button" className="property-overview-edit" disabled={savingSku} onClick={() => {
                    setSkuDraft(null);
                    setSkuSaveFailed(false);
                  }}>Cancel</button>
                </div>
                {skuSaveFailed && <p className="property-sku-error" role="alert">Unable to save the SKU. Try again.</p>}
              </form>
            )}
          </dd>
        </div>
      </dl>}
    </article>
    <article className="property-overview-section property-address-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="pin" />Address</h2>{editButton('address', 'address')}</div>
      {editor?.section === 'address' ? editor.content : <dl className="property-address-list">{address.map((field) => <div key={field.label}><dt><WorkspaceIcon name={field.icon} /><span>{field.label}</span></dt><dd>{field.value || '—'}</dd></div>)}</dl>}
    </article>
    <article className="property-overview-section property-contacts-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="users" />Contacts</h2>{editButton('contacts', 'contacts')}</div>
      {editor?.section === 'contacts' ? editor.content : property.contacts.length ? <div className="property-contact-list">{property.contacts.map((relation) => {
        const contact = relation.contact;
        const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ') || 'Unnamed Contact';
        const initials = [contact.firstName?.[0], contact.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';
        return <div className="property-contact-row" key={relation.id}><span className="property-contact-avatar" aria-hidden="true">{initials}</span><div className="property-contact-person"><strong>{name}</strong><span>{formatLabel(relation.role)}</span></div><div className="property-contact-methods"><span><WorkspaceIcon name="mail" />{contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : 'No email registered'}</span><span><WorkspaceIcon name="phone" />{contact.phone ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : 'No phone registered'}</span></div></div>;
      })}</div> : <p className="property-overview-empty">No contacts registered.</p>}
    </article>
    <article className="property-overview-section property-water-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="pool" />Water Bodies</h2>{editButton('waterBodies', 'water bodies')}</div>
      {editor?.section === 'waterBodies' ? editor.content : property.waterBodies.length ? <div className="property-water-summary"><strong>{property.waterBodies.length} total</strong><div className="property-water-tags">{property.waterBodies.map((body) => <span key={body.id}>{formatLabel(body.type)} · {body.name}{body.size && body.type !== 'SPA' ? ` · ${formatLabel(body.size)}` : ''}{body.gallons ? ` · ${body.gallons.toLocaleString('en-US')} gal` : ''}</span>)}</div></div> : <p className="property-overview-empty">No water bodies registered.</p>}
    </article>
    <article className="property-overview-section property-sharepoint-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="folder" />SharePoint</h2>{editButton('sharepoint', 'SharePoint')}</div>
      {editor?.section === 'sharepoint' ? editor.content : property.sharepointFolderUrl ? <a className="property-folder-link" href={property.sharepointFolderUrl} target="_blank" rel="noreferrer"><WorkspaceIcon name="external" />Open Property Folder</a> : <div className="property-folder-pending"><p className="property-overview-empty">The SharePoint folder is not available yet.</p><button type="button" className="property-overview-edit" onClick={onRetrySharePoint} disabled={creatingSharePoint}>{creatingSharePoint ? 'Creating folder...' : 'Retry SharePoint'}</button></div>}
    </article>
    <PropertyEstimateApprovers propertyId={property.id} contacts={property.contacts} source="COMMERCIAL"
      canEdit={property.lifecycleStatus !== 'INACTIVE'} editDisabled={Boolean(editor)} compactEdit className="property-overview-section property-overview-estimate-approvers" />
  </section>;
}
