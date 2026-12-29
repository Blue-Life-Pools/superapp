import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { WorkspaceIcon } from './WorkspaceIcon';
import { proposalServiceOptions } from './proposalServices';
import type { ProposalService } from './proposalServices';
import type { CalculatorSettings, ProposalCalculation, ProposalContext, ProposalFuelSettings, ProposalWaterBody } from './proposalCostModel';
import './ProposalCalculator.css';

type Props = {
  sidebar: ReactNode; headerActions: ReactNode;
  property: {
    name: string; addressLine1: string | null; city: string | null; state: string | null; zipCode: string | null;
    formattedAddress?: string | null; latitude?: string | number | null; longitude?: string | number | null;
    managementCompany: { name: string } | null;
  };
  calculation: ProposalCalculation; settings: CalculatorSettings; context: ProposalContext | null; historyLoading: boolean; historyError: string;
  manualChemicals: number | null; estimateLoading: boolean; estimateError: boolean;
  services: ProposalService[]; internalName: string; saving: boolean;
  onUpdate: (index: number, changes: Partial<ProposalWaterBody>) => void;
  onChemicals: (value: number | null) => void; onServices: (services: ProposalService[]) => void;
  onFuel: (changes: Partial<ProposalFuelSettings>) => void;
  onInternalName: (value: string) => void;
  onClose: () => void; onSave: () => void; onRetryHistory: () => void;
};
const money = (value: number | null) => value === null ? '—' : value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/^./, letter => letter.toUpperCase());
const officeAddress = '811 E 131st Ave, Tampa, FL 33612-4424, USA';
const monthLabel = (value: string | null) => value ? new Date(`${value}-01T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const coreServices: ProposalService[] = ['Chemical Testing & Balancing', 'Skimming', 'Brushing', 'Vacuuming', 'Filter Service', 'Chemical Supply'];

export function ProposalCalculator(props: Props) {
  const { property, calculation: calc, settings, context, services, onUpdate } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, []);
  const address = [property.addressLine1, property.city, property.state, property.zipCode].map(part => part?.trim()).filter(Boolean).join(', ');
  const latitude = Number(property.latitude);
  const longitude = Number(property.longitude);
  const coordinates = property.latitude != null && property.longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0)
    ? `${latitude},${longitude}` : null;
  const destination = (property.addressLine1?.trim() && address) || property.formattedAddress?.trim() || coordinates;
  const directions = new URLSearchParams({ api: '1', origin: officeAddress, travelmode: 'driving' });
  if (destination) directions.set('destination', destination);
  const directionsUrl = `https://www.google.com/maps/dir/?${directions}`;
  const updateMileage = (miles: number) => props.onFuel({ oneWayMiles: Number.isFinite(miles) ? Math.max(0, miles) : null });
  const management = property.managementCompany?.name ?? 'Not assigned';
  const history = context?.chemicalHistory;
  const included = calc.lines.filter(line => line.body.include);
  const waitingForChemicals = calc.chemicalCost === null && (props.historyLoading || props.estimateLoading);
  const needsChemicalEntry = settings.chemicalsIncluded && included.length > 0 &&
    (props.manualChemicals !== null || (calc.chemicalCost === null && !waitingForChemicals));
  const serviceOption = (service: ProposalService) => <label className="proposal-page-service" key={service}><input type="checkbox" checked={services.includes(service)} onChange={event => props.onServices(proposalServiceOptions.filter(option => option === service ? event.target.checked : services.includes(option)))} /><span>{service}</span></label>;
  const canSave = !props.saving && !props.historyLoading && calc.chemicalCost !== null && calc.estimatedGasoline !== null && included.length > 0 && services.length > 0 && included.every(line => line.costs!.revenue > 0);
  return <div className="page app-page commercial-proposal-page">
    {props.sidebar}
    <main className="proposal-workspace-content" aria-label="Commercial proposal calculator">
      <div className="proposal-page-navigation"><button type="button" onClick={props.onClose} disabled={props.saving}><WorkspaceIcon name="arrow-left" />Back to Commercial</button>{props.headerActions}</div>
      <header className="proposal-page-heading">
        <span className="proposal-page-heading-icon"><WorkspaceIcon name="reports" /></span>
        <div><h1 ref={heading} tabIndex={-1}>Generate Proposal</h1><p>Pricing Calculator and monthly service proposal.</p></div>
        <div className="proposal-page-heading-actions">
          <strong>{money(calc.total)} <small>/ month</small></strong>
          <button type="button" className="proposal-page-save" onClick={props.onSave} disabled={!canSave}>{props.saving ? 'Saving…' : 'Save Proposal'}</button>
        </div>
      </header>
      <div className="proposal-page-internal-name"><label>Internal proposal name (optional)<input aria-label="Internal proposal name" maxLength={120} value={props.internalName} disabled={props.saving} placeholder="e.g. Pool and fountain · 2027 renewal" onChange={event => props.onInternalName(event.target.value)} /></label><small>Internal use only. Excluded from the PDF and customer email.</small></div>
      <div className="proposal-page-identity">
        {[{ icon: 'properties', title: 'Property', value: property.name }, { icon: 'pin', title: 'Address', value: address || 'Not recorded' }, { icon: 'drop', title: 'Water bodies', value: String(included.length) }, { icon: 'users', title: 'Management Company', value: management }].map(item => <div key={item.title}><WorkspaceIcon name={item.icon as 'properties' | 'pin' | 'drop' | 'users'} /><div><span>{item.title}</span><strong>{item.value}</strong></div></div>)}
      </div>
      <div className="proposal-page-overview">
        <div className="proposal-page-map-panel">
          <div className="proposal-page-map">{destination ? <><iframe title={`Property map for ${property.name}`} src={`https://www.google.com/maps?q=${encodeURIComponent(destination)}&output=embed`} loading="lazy" /><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`} target="_blank" rel="noreferrer">View property on map <WorkspaceIcon name="external" /></a></> : <span>Property location not recorded</span>}</div>
          <div className="proposal-page-map-mileage">
            <label>Office to property (one-way miles)
              <input type="number" min="0" step="0.01" value={settings.fuel.oneWayMiles ?? ''} onChange={event => updateMileage(event.currentTarget.valueAsNumber)} />
            </label>
            <a href={directionsUrl} target="_blank" rel="noreferrer">View route from office <WorkspaceIcon name="external" /></a>
          </div>
        </div>
        <div className="proposal-page-history" aria-live="polite">
          <div><WorkspaceIcon name="calendar" /><div><span>Recorded monthly fee{context?.latestFee ? ` · ${monthLabel(context.latestFee.month)}` : ''}</span><strong>{props.historyLoading ? 'Loading…' : money(context?.latestFee?.monthlyFee ?? null)}</strong></div></div>
          <div><WorkspaceIcon name="chemicals" /><div><span>Recorded chemicals{history?.months ? ` · ${monthLabel(history.from)} – ${monthLabel(history.to)}` : ''}</span><strong>{props.historyLoading ? 'Loading…' : history?.averageMonthlyCost != null ? `${money(history.averageMonthlyCost)} / month` : 'No recorded history'}</strong></div></div>
        </div>
      </div>
      {props.historyError && <p className="proposal-page-alert" role="alert">{props.historyError} <button type="button" onClick={props.onRetryHistory}>Retry history</button></p>}
      {waitingForChemicals && included.length > 0 && <p role="status">Looking up chemical costs…</p>}
      {needsChemicalEntry && <div className="proposal-page-chemical-entry">
        <label>Monthly chemical estimate ($)
          <input type="number" min="0" step="0.01" value={props.manualChemicals ?? ''}
            onChange={event => {
              const value = event.currentTarget.valueAsNumber;
              props.onChemicals(Number.isFinite(value) ? Math.max(0, value) : null);
            }} />
        </label>
        {props.estimateError && !props.historyError &&
          <button type="button" onClick={props.onRetryHistory}>Retry estimate</button>}
      </div>}
      <section className="proposal-page-section" aria-labelledby="proposal-services-heading"><div className="proposal-page-section-heading"><div><h2 id="proposal-services-heading">Included Services</h2></div><div className="proposal-page-text-actions"><button type="button" onClick={() => props.onServices([...proposalServiceOptions])}>Select all</button><button type="button" onClick={() => props.onServices([])}>Clear</button></div></div><div className="proposal-page-services">{coreServices.map(serviceOption)}</div><details className="proposal-page-additional"><summary>Additional services · {services.filter(service => !coreServices.includes(service)).length} selected</summary><div className="proposal-page-services">{proposalServiceOptions.filter(service => !coreServices.includes(service)).map(serviceOption)}</div></details></section>
      <section className="proposal-page-section" aria-labelledby="proposal-bodies-heading"><h2 id="proposal-bodies-heading">Water Bodies &amp; Service</h2><p>Inputs from CRM, with editable quote assumptions.</p>
        <div className="proposal-page-bodies">{calc.lines.map((line, index) => {
          const { body, costs } = line;
          return <article className={`proposal-page-body${body.include ? '' : ' is-excluded'}`} key={body.id}>
            <header><div className="proposal-page-body-name"><WorkspaceIcon name={body.type === 'DECORATIVE_WATER_FEATURE' ? 'fountain' : 'pool'} /><label><input type="checkbox" aria-label={`Include ${body.name}`} checked={body.include} onChange={event => onUpdate(index, { include: event.target.checked })} /><strong>{body.name}</strong></label><div className="proposal-page-tags">{body.gallons !== null && <span>{body.gallons.toLocaleString('en-US')} GAL</span>}<span>{body.category ? label(body.category) : 'Size not specified'}</span><span>CRM data</span></div></div><div className="proposal-page-body-price"><strong>{costs ? money(costs.revenue) : 'Excluded'}</strong></div></header>
            <fieldset disabled={!body.include} className="proposal-page-fields">
              <label>Size<select aria-label={`Size for ${body.name}`} value={body.category} onChange={event => onUpdate(index, { category: event.target.value })}><option value="">Unspecified size</option>{['SMALL', 'MEDIUM', 'LARGE', 'EXTRA_LARGE'].map(size => <option key={size} value={size}>{label(size)}</option>)}</select></label>
              <label>Visits per week<select aria-label={`Weekly frequency for ${body.name}`} value={body.frequency} onChange={event => onUpdate(index, { frequency: event.target.value })}>{[1, 2, 3, 5, 6].map(visits => <option key={visits} value={`${visits}x Weekly`}>{visits}</option>)}</select></label>
              <label>Monthly quote ($)<input aria-label={`Monthly quoted price for ${body.name}`} type="number" min="1" step="1" value={line.quotePrice || ''} onChange={event => onUpdate(index, { monthlyPrice: Number(event.target.value), priceManuallyAdjusted: true, priceMode: 'CUSTOM' })} /></label>
              <label>Disinfection system (assumed)<select aria-label={`Disinfection system for ${body.name}`} value={body.disinfectionSystem ? 'YES' : 'NO'} onChange={event => onUpdate(index, { disinfectionSystem: event.target.value === 'YES' })}><option value="YES">Yes</option><option value="NO">No · +5%</option></select></label>
              <label>Access (assumed)<select aria-label={`Access for ${body.name}`} value={body.accessDifficulty} onChange={event => onUpdate(index, { accessDifficulty: event.target.value as ProposalWaterBody['accessDifficulty'] })}><option value="SIMPLE">Simple · no surcharge</option><option value="COMPLEX">Complex · +5%</option></select></label>
            </fieldset>
          </article>;
        })}</div>
        {!calc.lines.length && <p>No water bodies recorded. Add a water body in the property record before creating a proposal.</p>}
      </section>
    </main>
  </div>;
}
