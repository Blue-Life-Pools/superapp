import type { ReactNode } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';
import { PropertyEstimateApprovers } from './PropertyEstimateApprovers';
import { PropertyEditTarget } from './PropertyEditTarget';
import { PropertyMonthlyFee } from './PropertyMonthlyFee';

export type PropertyOverviewSection = 'journey' | 'information' | 'address' | 'contacts' | 'waterBodies' | 'sharepoint';

export type PropertyOverviewField = 'name' | 'propertyType' | 'segment' | 'leadSource' | 'lifecycleStatus' | 'managementCompanyName'
  | 'serviceStartDate' | 'terminationNoticeDate' | 'lastServiceDate' | 'sku' | 'maintenanceChiefInfo'
  | 'addressLine1' | 'city' | 'county' | 'stateZip';

type OverviewProperty = {
  id: string;
  sku?: string | null;
  propertyType: string | null; segment: string | null; leadSource: string | null; lifecycleStatus: string;
  terminationNoticeDate: string | null; lastServiceDate: string | null;
  managementCompany: { name: string } | null;
  addressLine1: string | null; city: string | null; county: string | null; state: string | null; zipCode: string | null;
  sharepointFolderUrl: string | null; maintenanceChiefInfo: string | null;
  contacts: Array<{ id: string; role: string | null; isPrimary: boolean; contact: { firstName: string | null; lastName: string | null; email: string | null; phone: string | null } }>;
  waterBodies: Array<{ id: string; name: string; type: string; size: string | null; gallons: number | null }>;
};

export function CommercialPropertyOverview({ property, serviceStart, defaultSku, formatLabel, editor, onEdit, canEdit, canEditSku, canViewMonthlyFee, onRetrySharePoint, creatingSharePoint }: {
  property: OverviewProperty; serviceStart: string; defaultSku: string;
  formatLabel: (value: string | null) => string;
  editor: { section: PropertyOverviewSection; field: PropertyOverviewField | null; content: ReactNode } | null;
  onEdit: (section: PropertyOverviewSection, field?: PropertyOverviewField) => void;
  canEdit: boolean; canEditSku: boolean;
  canViewMonthlyFee: boolean;
  onRetrySharePoint: () => void; creatingSharePoint: boolean;
}) {
  const status = property.lifecycleStatus === 'INACTIVE' ? 'Inactive' : property.lifecycleStatus === 'CLIENT' ? 'Client' : 'Lead';
  const fields = [
    { field: 'propertyType', label: 'Property Type', value: formatLabel(property.propertyType), icon: 'home' },
    { field: 'leadSource', label: 'Lead Source', value: formatLabel(property.leadSource), icon: 'tag' },
    { field: 'segment', label: 'Segment', value: formatLabel(property.segment), icon: 'layers' },
    { field: 'lifecycleStatus', label: 'Commercial Status', value: status, icon: 'users' },
    { field: 'managementCompanyName', label: 'Management Company', value: property.managementCompany?.name || '—', icon: 'properties' },
    { field: 'sku', label: 'SKU', value: property.sku ?? defaultSku, icon: 'tag' },
    ...(property.maintenanceChiefInfo || canEdit ? [{
      field: 'maintenanceChiefInfo', label: 'Maintenance Contact', value: property.maintenanceChiefInfo || '—', icon: 'users',
    } as const] : []),
  ] as const;
  const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }) : '—';
  const serviceDates = [
    { field: 'serviceStartDate', label: 'Service Start', value: serviceStart },
    { field: 'terminationNoticeDate', label: 'Termination Notice Date', value: dateLabel(property.terminationNoticeDate) },
    { field: 'lastServiceDate', label: 'Last Service Date', value: dateLabel(property.lastServiceDate) },
  ] as const;
  const address = [
    { field: 'addressLine1', label: 'Address', value: property.addressLine1, icon: 'pin' },
    { field: 'city', label: 'City', value: property.city, icon: 'properties' },
    { field: 'county', label: 'County', value: property.county, icon: 'map' },
    { field: 'stateZip', label: 'State / ZIP', value: [property.state, property.zipCode].filter(Boolean).join(' '), icon: 'pin' },
  ] as const;
  const editAction = (section: PropertyOverviewSection, field?: PropertyOverviewField) =>
    canEdit && !editor && (field !== 'sku' || canEditSku) ? () => onEdit(section, field) : undefined;
  const fieldValue = (section: PropertyOverviewSection, field: PropertyOverviewField, label: string, value: ReactNode) =>
    editor?.section === section && editor.field === field ? editor.content :
      <PropertyEditTarget label={label} onEdit={editAction(section, field)}>{value}</PropertyEditTarget>;
  const groupValue = (section: PropertyOverviewSection, label: string, value: ReactNode) =>
    <PropertyEditTarget label={label} onEdit={editAction(section)}>{value}</PropertyEditTarget>;

  return <section className="property-overview-layout" aria-label="General information">
    <article className="property-overview-section property-information-section">
      <div className="property-overview-heading"><h2><WorkspaceIcon name="info" />Property Information</h2></div>
      <dl className="property-overview-fields">
        {fields.map(field => <div key={field.label}>
          <dt><WorkspaceIcon name={field.icon} /><span>{field.label}</span></dt>
          <dd>{fieldValue('information', field.field, field.label, field.field === 'lifecycleStatus'
            ? <span className={`lifecycle-badge lifecycle-${property.lifecycleStatus.toLowerCase()}`}>{field.value}</span>
            : field.value)}</dd>
        </div>)}
        {canViewMonthlyFee && <div>
          <dt><WorkspaceIcon name="coins" /><span>Monthly Fee</span></dt>
          <dd><PropertyMonthlyFee propertyId={property.id} canEdit={!editor} /></dd>
        </div>}
      </dl>
      <dl className="property-overview-fields property-service-dates">
        {serviceDates.map(field => <div key={field.field}>
          <dt><WorkspaceIcon name="calendar" /><span>{field.label}</span></dt>
          <dd>{fieldValue('information', field.field, field.label, field.value)}</dd>
        </div>)}
      </dl>
    </article>
    <article className="property-overview-section property-address-section">
      <div className="property-overview-heading"><h2><WorkspaceIcon name="pin" />Address</h2></div>
      <dl className="property-address-list">
        {address.map(field => <div key={field.label}>
          <dt><WorkspaceIcon name={field.icon} /><span>{field.label}</span></dt>
          <dd>{fieldValue('address', field.field, field.label, field.value || '—')}</dd>
        </div>)}
      </dl>
    </article>
    <article className="property-overview-section property-contacts-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="users" />{groupValue('contacts', 'contacts', 'Contacts')}</h2></div>
      {editor?.section === 'contacts' ? editor.content : property.contacts.length ? <div className="property-contact-list">{property.contacts.map((relation) => {
        const contact = relation.contact;
        const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ') || 'Unnamed Contact';
        const initials = [contact.firstName?.[0], contact.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';
        return <div className="property-contact-row" key={relation.id}><span className="property-contact-avatar" aria-hidden="true">{initials}</span><div className="property-contact-person"><strong>{groupValue('contacts', name, name)}</strong><span>{groupValue('contacts', `${name}'s role`, formatLabel(relation.role))}</span></div><div className="property-contact-methods"><span><WorkspaceIcon name="mail" />{contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : 'No email registered'}</span><span><WorkspaceIcon name="phone" />{contact.phone ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : 'No phone registered'}</span></div></div>;
      })}</div> : <p className="property-overview-empty">No contacts registered.</p>}
    </article>
    <article className="property-overview-section property-water-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="pool" />{groupValue('waterBodies', 'water bodies', 'Water Bodies')}</h2></div>
      {editor?.section === 'waterBodies' ? editor.content : property.waterBodies.length ? <div className="property-water-summary"><strong>{groupValue('waterBodies', 'water bodies', `${property.waterBodies.length} total`)}</strong><div className="property-water-tags">{property.waterBodies.map((body) => <span key={body.id}>{groupValue('waterBodies', body.name, <>{formatLabel(body.type)} · {body.name}{body.size && body.type !== 'SPA' ? ` · ${formatLabel(body.size)}` : ''}{body.gallons ? ` · ${body.gallons.toLocaleString('en-US')} gal` : ''}</>)}</span>)}</div></div> : <p className="property-overview-empty">No water bodies registered.</p>}
    </article>
    <article className="property-overview-section property-sharepoint-section"><div className="property-overview-heading"><h2><WorkspaceIcon name="folder" />{groupValue('sharepoint', 'SharePoint folder URL', 'SharePoint')}</h2></div>
      {editor?.section === 'sharepoint' ? editor.content : property.sharepointFolderUrl ? <a className="property-folder-link" href={property.sharepointFolderUrl} target="_blank" rel="noreferrer"><WorkspaceIcon name="external" />Open Property Folder</a> : <div className="property-folder-pending"><p className="property-overview-empty">The SharePoint folder is not available yet.</p><button type="button" className="property-overview-edit" onClick={onRetrySharePoint} disabled={creatingSharePoint}>{creatingSharePoint ? 'Creating folder...' : 'Retry SharePoint'}</button></div>}
    </article>
    <PropertyEstimateApprovers propertyId={property.id} contacts={property.contacts} source="COMMERCIAL"
      canEdit={canEdit && property.lifecycleStatus !== 'INACTIVE'} editDisabled={Boolean(editor)} inlineEdit className="property-overview-section property-overview-estimate-approvers" />
  </section>;
}
