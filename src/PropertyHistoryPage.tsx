import { SearchField } from './SearchField';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { API_URL, apiFetch as fetch } from './api';
import { QualityFindingPhotos } from './QualityFindingPhotos';
import { qualityArchived } from './qualityArchive';
import { ChemicalOverconsumptionReport } from './ChemicalOverconsumptionReport';
import type { Dashboard as ChemicalDashboard } from './ChemicalConsumptionPanel';
import { chemicalReportMonth, chlorineOverages } from './chemicalConsumptionAlerts';
import { daysUntilInspection, englishChemical, englishHealthStatus, healthDate, inspectionSignal } from './healthDisplay';
import { healthHistoryDate, indexPropertyHealthTickets, propertyNameKey, ticketInspectionDate } from './propertyHistory';
import type { PropertyHealthTicket } from './propertyHistory';
import { filterPropertyHistoryByMonth } from './propertyHistoryMonth';
import { paginateProperties } from './propertyPagination';
import { WorkspaceIcon } from './WorkspaceIcon';
import { PropertyEstimateApprovers } from './PropertyEstimateApprovers';
import { PropertyMonthlyFee } from './PropertyMonthlyFee';

type HistoryProperty = {
  id: string; name: string; code: string | null; lifecycleStatus: string; serviceStartDate: string | null;
  terminationNoticeDate: string | null; lastServiceDate: string | null; updatedAt?: string;
  propertyType: string | null; segment: string | null; addressLine1: string | null; city: string | null;
  state: string | null; zipCode: string | null; county: string | null; maintenanceChiefInfo: string | null;
  sharepointFolderUrl: string | null;
  managementCompany: { id: string; name: string } | null;
  contacts: Array<{ id: string; role: string | null; isPrimary: boolean; contact: { id: string; firstName: string | null; lastName: string | null; email: string | null; phone: string | null } }>;
  waterBodies: Array<{ id: string; name: string; technicianName: string | null; type: string; size: string | null; gallons: number | null; active: boolean }>;
};
type GeneralInformationForm = {
  name: string;
  managementCompanyName: string;
  propertyType: string;
  segment: string;
  terminationNoticeDate: string;
  lastServiceDate: string;
  addressLine1: string;
  city: string;
  county: string;
  state: string;
  zipCode: string;
  maintenanceChiefInfo: string;
};
type ContactInformationForm = {
  contactId?: string;
  firstName: string;
  lastName: string;
  role: string;
  email: string;
  phone: string;
  isPrimary: boolean;
};
type WaterBodyInformationForm = {
  name: string;
  technicianName: string;
  type: string;
  size: string;
  gallons: string;
  active: boolean;
};
type PropertyReport = {
  id: string; occurredAt: string; propertyId?: string | null; propertyName: string; importance: 'HIGH' | 'MEDIUM' | 'LOW';
  description: string; requiresInspector: boolean; status: 'PENDING' | 'SOLVED'; resolution?: string | null; solvedByName?: string | null;
  type: { name: string; color?: string }; technician: { name: string; color?: string }; supervisor: { name: string };
  inspector?: { name: string } | null; attachments?: Array<{ id: string; fileName: string; sharepointWebUrl: string }>;
};
type PropertyComplaint = {
  id: string; propertyId: string; complaint: string; createdAt: string; requiresEstimate: boolean; typeOfCall?: 'CALL' | 'COMPLAINT'; status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  property?: { id: string; name: string };
};
type QualityPhoto = { name: string; data: string };
type PropertyQualityInspection = { id: string; propertyId: string; visitDate: string; updatedAt?: string; technicianName: string; waterBody?: { name: string } | null; readings?: Record<string, string> | null; dosages?: Record<string, string> | null; notes?: string | null; findings: Array<{ id?: string; description: string; severity: string; status: string; requiresEstimate?: boolean; photos?: QualityPhoto[] }> };
type Tab = 'overview' | 'general' | 'reports' | 'health' | 'complaints' | 'quality' | 'chemicals';
type AlertFilter = 'all' | 'reports' | 'health' | 'complaints' | 'quality' | 'chemicals';
const tabs: Array<[Tab, string]> = [['overview', 'Overview'], ['general', 'General information'], ['reports', 'Reports'], ['health', 'Health Department'], ['complaints', 'Complaints'], ['quality', 'Quality'], ['chemicals', 'Chemicals']];
const checklistFields = [
  ['Quimico', 'Chemical'], ['Feeders', 'Feeders'], ['Main drain', 'Main drain'], ['Flow meter /  Flow rate', 'Flow meter / Flow rate'],
  ['Life Hook, safety line', 'Safety line'], ['Gauges, gutters, Plugs', 'Gauges / Gutters / Plugs'], ['Rules / Water level', 'Rules / Water level'], ['Step / Handrail', 'Step / Handrail'],
];
function label(value: string | null) { return value ? value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : 'Not assigned'; }
function ticketStatus(value: string) { return value === 'CLOSED' ? 'Closed' : value === 'IN_PROGRESS' ? 'In progress' : 'New'; }
function checklist(value: string, chemical: boolean) {
  let values = [value];
  try { const parsed: unknown = JSON.parse(value); if (Array.isArray(parsed)) values = parsed.map(String); } catch {}
  return values.map((item) => chemical ? englishChemical(item) : item).join(', ');
}
function info(title: string, value: ReactNode, accent = '') { return <div className={'history-info-item' + (accent ? ' ' + accent : '')} key={title}><dt>{title}</dt><dd>{value || 'Not assigned'}</dd></div>; }
function reportDate(value: string, timeZone = 'UTC') { return new Date(value).toLocaleDateString('en-US', { timeZone }); }
const propertyReadingLabels: Record<string, string> = { pH: 'pH', Chlorine: 'Chlorine (ppm)', Alkalinity: 'Alkalinity (ppm)', Phosphates: 'Phosphates (ppb)', Stabilizer: 'Stabilizer (ppm)', Salt: 'Salt (ppm)', Calcium: 'Calcium (ppm)', Temperature: 'Water temperature (°F)', 'Saturation index': 'Saturation index' };
function propertyReadingLevel(key: string, rawValue: string) {
  const value = Number(rawValue);
  if (!Number.isFinite(value)) return 'normal';
  if (key === 'pH') return value < 7 || value > 7.8 ? 'alert' : value < 7.1 || value > 7.7 ? 'warning' : 'normal';
  if (key === 'Chlorine') return value === 0 || value > 7 ? 'alert' : value <= 1 || value >= 6 ? 'warning' : 'normal';
  if (key === 'Salt') return value > 4500 ? 'alert' : value >= 4000 ? 'warning' : 'normal';
  if (key === 'Calcium') return value > 500 ? 'alert' : value >= 450 ? 'warning' : 'normal';
  if (key === 'Alkalinity') return value < 80 || value > 120 ? 'alert' : value < 90 || value > 110 ? 'warning' : 'normal';
  if (key === 'Phosphates') return value > 300 ? 'alert' : value >= 200 ? 'warning' : 'normal';
  if (key === 'Stabilizer') return value < 30 || value > 60 ? 'alert' : value < 40 || value > 50 ? 'warning' : 'normal';
  if (key === 'Saturation index') return value < -0.3 || value > 0.3 ? 'alert' : value <= -0.25 || value >= 0.25 ? 'warning' : 'normal';
  if (key === 'Temperature') return value > 104 ? 'alert' : value >= 101 ? 'warning' : 'normal';
  return 'normal';
}
function reportStatus(value: PropertyReport['status']) { return value === 'SOLVED' ? 'Solved' : 'Pending'; }
function reportImportance(value: PropertyReport['importance']) { return value === 'HIGH' ? 'High' : value === 'LOW' ? 'Low' : 'Medium'; }
function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
function propertyWords(value: string) { return propertyNameKey(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean).map((word) => word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word); }
function propertyToGeneralInformation(property: HistoryProperty): GeneralInformationForm {
  return {
    name: property.name,
    managementCompanyName: property.managementCompany?.name || '',
    propertyType: property.propertyType || '',
    segment: property.segment || '',
    terminationNoticeDate: property.terminationNoticeDate?.slice(0, 10) ?? '',
    lastServiceDate: property.lastServiceDate?.slice(0, 10) ?? '',
    addressLine1: property.addressLine1 || '',
    city: property.city || '',
    county: property.county || '',
    state: property.state || '',
    zipCode: property.zipCode || '',
    maintenanceChiefInfo: property.maintenanceChiefInfo || '',
  };
}
function propertyToContactInformation(property: HistoryProperty): ContactInformationForm[] {
  return property.contacts.map((relation) => ({
    contactId: relation.contact.id,
    firstName: relation.contact.firstName || '',
    lastName: relation.contact.lastName || '',
    role: relation.role || '',
    email: relation.contact.email || '',
    phone: relation.contact.phone || '',
    isPrimary: relation.isPrimary,
  }));
}
function propertyToWaterBodyInformation(property: HistoryProperty): WaterBodyInformationForm[] {
  return property.waterBodies.map((body) => ({
    name: body.name,
    technicianName: body.technicianName || '',
    type: body.type,
    size: body.size || '',
    gallons: body.gallons == null ? '' : String(body.gallons),
    active: body.active,
  }));
}

export function PropertyHistoryPage({ sidebar, properties, canEdit, canViewMonthlyFee, onOpenHealth, onOpenReports, onNewProperty, onPropertyUpdated }: { sidebar: ReactNode; properties: HistoryProperty[]; canEdit: boolean; canViewMonthlyFee: boolean; onOpenHealth?: () => void; onOpenReports?: () => void; onNewProperty: () => void; onPropertyUpdated: (property: HistoryProperty) => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [specificMonth, setSpecificMonth] = useState(() => chemicalReportMonth());
  const historyPeriodLabel = selectedMonth === 'all' ? 'All months' : selectedMonth;
  const [chemicalDashboard, setChemicalDashboard] = useState<ChemicalDashboard>({ properties: [], periods: [] });
  const [chemicalsLoading, setChemicalsLoading] = useState(true);
  const [chemicalsError, setChemicalsError] = useState('');
  const [loadedChemicalMonth, setLoadedChemicalMonth] = useState('');

  const [tickets, setTickets] = useState<PropertyHealthTicket[]>([]);
  const [reports, setReports] = useState<PropertyReport[]>([]);
  const [complaints, setComplaints] = useState<PropertyComplaint[]>([]);
  const [qualityInspections, setQualityInspections] = useState<PropertyQualityInspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const [editingGeneral, setEditingGeneral] = useState(false);
  const [generalForm, setGeneralForm] = useState<GeneralInformationForm | null>(null);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [creatingSharePointFolder, setCreatingSharePointFolder] = useState(false);
  const [sharePointUrlDraft, setSharePointUrlDraft] = useState('');
  const [savingSharePointUrl, setSavingSharePointUrl] = useState(false);
  const [generalMessage, setGeneralMessage] = useState('');
  const [editingContacts, setEditingContacts] = useState(false);
  const [contactForms, setContactForms] = useState<ContactInformationForm[]>([]);
  const [savingContacts, setSavingContacts] = useState(false);
  const [contactsMessage, setContactsMessage] = useState('');
  const [editingWaterBodies, setEditingWaterBodies] = useState(false);
  const [waterBodyForms, setWaterBodyForms] = useState<WaterBodyInformationForm[]>([]);
  const [savingWaterBodies, setSavingWaterBodies] = useState(false);
  const [waterBodiesMessage, setWaterBodiesMessage] = useState('');
  const [savingLifecycleStatus, setSavingLifecycleStatus] = useState(false);
  const [previewQualityPhoto, setPreviewQualityPhoto] = useState<QualityPhoto | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        async function loadAllHealthTickets() {
          const rows: PropertyHealthTicket[] = [];
          let offset = 0;
          while (true) {
            const response = await fetch(`${API_URL}/health-department/tickets?offset=${offset}&limit=50`, { signal: controller.signal });
            if (!response.ok) throw new Error('Unable to load Health Department history.');
            const payload = await response.json() as { items?: unknown; hasMore?: boolean } | unknown[];
            const items = Array.isArray(payload) ? payload : payload && Array.isArray(payload.items) ? payload.items : null;
            if (!items) throw new Error('Unable to load Health Department history.');
            rows.push(...items as PropertyHealthTicket[]);
            if (Array.isArray(payload) || !payload.hasMore || items.length === 0) break;
            offset += items.length;
          }
          return rows;
        }
        const [healthRows, reportsResponse, complaintsResponse, qualityRows] = await Promise.all([
          loadAllHealthTickets(),
          fetch(API_URL + '/reports', { signal: controller.signal }),
          fetch(API_URL + '/complaints', { signal: controller.signal }),
          qualityArchived ? [] : fetch(API_URL + '/quality-inspections', { signal: controller.signal }).then((response) => {
            if (!response.ok) throw new Error('Unable to load quality inspection history.');
            return response.json() as Promise<unknown>;
          }),
        ]);
        if (!reportsResponse.ok) throw new Error('Unable to load Reports history.');
        if (!complaintsResponse.ok) throw new Error('Unable to load complaints history.');
        const reportsDashboard: unknown = await reportsResponse.json();
        const complaintsRows: unknown = await complaintsResponse.json();
        if (!reportsDashboard || typeof reportsDashboard !== 'object' || !Array.isArray((reportsDashboard as { incidents?: unknown }).incidents) || !Array.isArray(complaintsRows) || !Array.isArray(qualityRows)) throw new Error('Unable to load the property history.');
        if (!controller.signal.aborted) { setTickets(healthRows); setReports((reportsDashboard as { incidents: PropertyReport[] }).incidents); setComplaints(complaintsRows as PropertyComplaint[]); setQualityInspections(qualityRows as PropertyQualityInspection[]); setError(''); }
      } catch (cause) {
        if (!controller.signal.aborted) setError((cause as Error).message);
      } finally { pending = false; if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    // Update deadline labels locally; do not download every history every minute.
    const timer = window.setInterval(() => setClock(new Date()), 60000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setChemicalsLoading(true);
    setChemicalsError('');
    setChemicalDashboard({ properties: [], periods: [] });
    void fetch(`${API_URL}/chemicals/consumption?month=${selectedMonth}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load chemical consumption for the selected period.');
        const data = await response.json() as ChemicalDashboard;
        if (!Array.isArray(data.properties) || !Array.isArray(data.periods)) throw new Error('Invalid chemical consumption response.');
        if (!controller.signal.aborted) { setChemicalDashboard(data); setLoadedChemicalMonth(selectedMonth); }
      })
      .catch((cause) => { if (!controller.signal.aborted) setChemicalsError((cause as Error).message); })
      .finally(() => { if (!controller.signal.aborted) setChemicalsLoading(false); });
    return () => controller.abort();
  }, [selectedMonth, refresh]);
  const chemicalAlertIndex = useMemo(() => {
    const result = new Map<string, number>();
    if (loadedChemicalMonth !== selectedMonth || chemicalsError) return result;
    for (const alert of chlorineOverages(chemicalDashboard.periods)) result.set(alert.propertyId, (result.get(alert.propertyId) || 0) + 1);
    return result;
  }, [chemicalDashboard, selectedMonth, chemicalsError, loadedChemicalMonth]);
  const chemicalReportLoading = chemicalsLoading || (!chemicalsError && loadedChemicalMonth !== selectedMonth);
  const monthlyHistory = useMemo(() => filterPropertyHistoryByMonth({ tickets, reports, complaints, qualityInspections }, selectedMonth), [tickets, reports, complaints, qualityInspections, selectedMonth]);
  const index = useMemo(() => indexPropertyHealthTickets(properties, monthlyHistory.tickets), [properties, monthlyHistory.tickets]);
  const reportIndex = useMemo(() => {
    const byProperty = new Map<string, PropertyReport[]>(properties.map((item) => [item.id, []]));
    const exactNames = new Map<string, HistoryProperty[]>();
    for (const item of properties) exactNames.set(propertyNameKey(item.name), [...(exactNames.get(propertyNameKey(item.name)) || []), item]);
    let unmatched = 0;
    for (const report of monthlyHistory.reports) {
      let match = report.propertyId ? properties.find((item) => item.id === report.propertyId) : undefined;
      if (!match) {
        const exact = exactNames.get(propertyNameKey(report.propertyName)) || [];
        if (exact.length === 1) match = exact[0];
      }
      if (!match) {
        const reportTokens = propertyWords(report.propertyName);
        const candidates = reportTokens.length < 2 ? [] : properties.filter((item) => {
          const propertyTokens = propertyWords(item.name);
          return reportTokens.every((word) => propertyTokens.includes(word)) || propertyTokens.every((word) => reportTokens.includes(word));
        });
        if (candidates.length === 1) match = candidates[0];
      }
      if (!match) { unmatched++; continue; }
      byProperty.get(match.id)!.push(report);
    }
    for (const rows of byProperty.values()) rows.sort((a, b) => (a.status === b.status ? 0 : a.status === 'PENDING' ? -1 : 1) || b.occurredAt.localeCompare(a.occurredAt));
    return { byProperty, unmatched };
  }, [properties, monthlyHistory.reports]);
  const complaintIndex = useMemo(() => {
    const byProperty = new Map<string, PropertyComplaint[]>(properties.map((item) => [item.id, []]));
    for (const complaint of monthlyHistory.complaints) {
      if (complaint.typeOfCall !== 'COMPLAINT') continue;
      if (complaint.status !== 'OPEN' && complaint.status !== 'IN_PROGRESS') continue;
      if (byProperty.has(complaint.propertyId)) byProperty.get(complaint.propertyId)!.push(complaint);
    }
    for (const rows of byProperty.values()) rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { byProperty };
  }, [monthlyHistory.complaints, properties]);
  const qualityIndex = useMemo(() => {
    const byProperty = new Map<string, number>(properties.map((item) => [item.id, 0]));
    for (const inspection of monthlyHistory.qualityInspections) {
      const openFindings = inspection.findings.filter((finding) => finding.status !== 'RESOLVED').length;
      if (byProperty.has(inspection.propertyId)) byProperty.set(inspection.propertyId, (byProperty.get(inspection.propertyId) || 0) + openFindings);
    }
    return { byProperty };
  }, [properties, monthlyHistory.qualityInspections]);
  const propertyAlerts = useMemo(() => {
    const alerts = new Map<string, { pendingReports: number; healthRecords: number; openComplaints: number; qualityFindings: number; chemicalOverages: number }>();
    for (const item of properties) {
      const pendingReports = (reportIndex.byProperty.get(item.id) || []).filter((report) => report.status === 'PENDING').length;
      const healthRecords = (index.byProperty.get(item.id) || []).filter((ticket) => ticket.status !== 'CLOSED').length;
      const openComplaints = complaintIndex.byProperty.get(item.id)?.length || 0;
      const qualityFindings = qualityIndex.byProperty.get(item.id) || 0;
      alerts.set(item.id, { pendingReports, healthRecords, openComplaints, qualityFindings, chemicalOverages: chemicalAlertIndex.get(item.id) || 0 });
    }
    return alerts;
  }, [chemicalAlertIndex, complaintIndex.byProperty, index.byProperty, properties, qualityIndex.byProperty, reportIndex.byProperty]);
  const alertTotals = useMemo(() => Array.from(propertyAlerts.values()).reduce((totals, alerts) => ({
    pendingReports: totals.pendingReports + alerts.pendingReports,
    healthRecords: totals.healthRecords + alerts.healthRecords,
    openComplaints: totals.openComplaints + alerts.openComplaints,
    qualityFindings: totals.qualityFindings + alerts.qualityFindings,
    chemicalOverages: totals.chemicalOverages + alerts.chemicalOverages,
  }), { pendingReports: 0, healthRecords: 0, openComplaints: 0, qualityFindings: 0, chemicalOverages: 0 }), [propertyAlerts]);
  const displayed = useMemo(() => properties.filter((property) => {
    const matchesSearch = propertyNameKey([property.name, property.addressLine1, property.city, property.managementCompany?.name].filter(Boolean).join(' ')).includes(propertyNameKey(search));
    const alerts = propertyAlerts.get(property.id) || { pendingReports: 0, healthRecords: 0, openComplaints: 0, qualityFindings: 0, chemicalOverages: 0 };
    const matchesAlert = alertFilter === 'all' || (alertFilter === 'chemicals' ? alerts.chemicalOverages > 0 : alertFilter === 'reports' ? alerts.pendingReports > 0 : alertFilter === 'health' ? alerts.healthRecords > 0 : alertFilter === 'complaints' ? alerts.openComplaints > 0 : alerts.qualityFindings > 0);
    return matchesSearch && matchesAlert;
  }).slice().sort((a, b) => a.name.localeCompare(b.name)), [alertFilter, properties, propertyAlerts, search]);
  const propertyPage = useMemo(() => paginateProperties(displayed, page, pageSize), [displayed, page, pageSize]);
  const property = properties.find((item) => item.id === selectedId);
  const history = property ? index.byProperty.get(property.id) || [] : [];
  const reportHistory = property ? reportIndex.byProperty.get(property.id) || [] : [];
  const complaintHistory = property ? complaintIndex.byProperty.get(property.id) || [] : [];
  const qualityHistory = property ? monthlyHistory.qualityInspections.filter((inspection) => inspection.propertyId === property.id) : [];
  useEffect(() => {
    if (qualityArchived || tab !== 'quality') return;
    document.querySelectorAll<HTMLElement>('.history-quality-values').forEach((group) => {
      const isReadingGroup = group.previousElementSibling?.textContent?.trim() === 'Readings';
      if (!isReadingGroup) return;
      group.querySelectorAll<HTMLElement>(':scope > span').forEach((card) => {
        const labelText = card.querySelector('small')?.textContent?.trim() || '';
        const valueText = card.querySelector('b')?.textContent?.trim() || '';
        const key = Object.entries(propertyReadingLabels).find(([, labelTextValue]) => labelTextValue === labelText)?.[0] || labelText;
        card.classList.add(`history-quality-reading-${propertyReadingLevel(key, valueText)}`);
      });
    });
  }, [qualityHistory, tab]);
  const qualityOpenFindings = qualityHistory.flatMap((inspection) => inspection.findings).filter((finding) => finding.status === 'OPEN').length;
  const qualityInProgressFindings = qualityHistory.flatMap((inspection) => inspection.findings).filter((finding) => finding.status === 'IN_PROGRESS').length;
  const deadlines = history.map((ticket) => ({ ticket, date: healthDate(ticket.healthData?.['Fecha Límite'] || '') })).filter(({ ticket, date }) => ticket.status !== 'CLOSED' && date && daysUntilInspection(date, clock) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const totalLinked = Array.from(index.byProperty.values()).reduce((sum, rows) => sum + rows.length, 0);
  const totalReportsLinked = Array.from(reportIndex.byProperty.values()).reduce((sum, rows) => sum + rows.length, 0);
  function select(id: string) { setSelectedId(id); setSharePointUrlDraft(properties.find((item) => item.id === id)?.sharepointFolderUrl ?? ''); setTab('overview'); setEditingGeneral(false); setGeneralForm(null); setGeneralMessage(''); setEditingContacts(false); setContactForms([]); setContactsMessage(''); setEditingWaterBodies(false); setWaterBodyForms([]); setWaterBodiesMessage(''); }
  function startGeneralEditing() {
    if (!property) return;
    setGeneralForm(propertyToGeneralInformation(property));
    setEditingGeneral(true);
    setGeneralMessage('');
  }
  function updateGeneralField(field: keyof GeneralInformationForm, value: string) {
    setGeneralForm((current) => current ? { ...current, [field]: value } : current);
  }
  async function saveGeneralInformation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!property || !generalForm || savingGeneral) return;

    const current = propertyToGeneralInformation(property);
    const noticeChanged = generalForm.terminationNoticeDate !== current.terminationNoticeDate;
    const lastServiceChanged = generalForm.lastServiceDate !== current.lastServiceDate;

    try {
      setSavingGeneral(true);
      setGeneralMessage('');
      const response = await fetch(`${API_URL}/properties/${property.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: generalForm.name.trim(),
          managementCompanyName: generalForm.managementCompanyName.trim(),
          propertyType: generalForm.propertyType || undefined,
          segment: generalForm.segment || undefined,
          ...(noticeChanged ? { terminationNoticeDate: generalForm.terminationNoticeDate || null } : {}),
          ...(lastServiceChanged ? { lastServiceDate: generalForm.lastServiceDate || null } : {}),
          ...(noticeChanged || lastServiceChanged ? { expectedUpdatedAt: property.updatedAt } : {}),
          addressLine1: generalForm.addressLine1.trim() || undefined,
          city: generalForm.city.trim() || undefined,
          county: generalForm.county.trim() || undefined,
          state: generalForm.state.trim() || undefined,
          zipCode: generalForm.zipCode.trim() || undefined,
          maintenanceChiefInfo: generalForm.maintenanceChiefInfo.trim() || undefined,
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(payload?.message) ? payload.message.join(' ') : payload?.message;
        throw new Error(message || 'The property information could not be saved.');
      }

      const refreshedResponse = await fetch(`${API_URL}/properties/${property.id}`);
      if (!refreshedResponse.ok) throw new Error('The saved property could not be refreshed.');
      const updatedProperty = await refreshedResponse.json() as HistoryProperty;
      onPropertyUpdated(updatedProperty);
      setGeneralForm(propertyToGeneralInformation(updatedProperty));
      setEditingGeneral(false);
      setGeneralMessage('Changes saved. Commercial and Home are now updated.');
    } catch (cause) {
      setGeneralMessage((cause as Error).message);
    } finally {
      setSavingGeneral(false);
    }
  }
  async function toggleLifecycleStatus() {
    if (!property || savingLifecycleStatus) return;
    const lifecycleStatus = property.lifecycleStatus === 'INACTIVE' ? 'CLIENT' : 'INACTIVE';
    try {
      setSavingLifecycleStatus(true);
      const response = await fetch(`${API_URL}/properties/${property.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lifecycleStatus }) });
      const payload = await response.json().catch(() => null) as HistoryProperty | { message?: string | string[] } | null;
      if (!response.ok) { const message = payload && 'message' in payload ? payload.message : undefined; throw new Error(Array.isArray(message) ? message.join(' ') : message || 'The service status could not be updated.'); }
      onPropertyUpdated(payload as HistoryProperty);
      setGeneralMessage(lifecycleStatus === 'INACTIVE' ? 'Property set as inactive.' : 'Property set as active.');
    } catch (cause) { setGeneralMessage((cause as Error).message); } finally { setSavingLifecycleStatus(false); }
  }
  async function createSharePointFolder() {
    if (!property || creatingSharePointFolder) return;

    try {
      setCreatingSharePointFolder(true);
      setGeneralMessage('');
      const response = await fetch(`${API_URL}/properties/${property.id}/sharepoint-folder`, { method: 'POST' });
      const payload = await response.json().catch(() => null) as HistoryProperty | { message?: string } | null;
      if (!response.ok) throw new Error(payload && 'message' in payload && payload.message ? payload.message : 'The SharePoint folder could not be created.');
      const updatedProperty = payload as HistoryProperty;
      onPropertyUpdated(updatedProperty);
      setSharePointUrlDraft(updatedProperty.sharepointFolderUrl ?? '');
      setGeneralMessage('SharePoint folder created and linked to this property.');
    } catch (cause) {
      setGeneralMessage((cause as Error).message);
    } finally {
      setCreatingSharePointFolder(false);
    }
  }
  async function saveSharePointUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!property || savingSharePointUrl) return;

    const sharepointFolderUrl = sharePointUrlDraft.trim();
    if (!isValidHttpUrl(sharepointFolderUrl)) {
      setGeneralMessage('Enter a valid SharePoint folder URL.');
      return;
    }

    try {
      setSavingSharePointUrl(true);
      setGeneralMessage('');
      const response = await fetch(`${API_URL}/properties/${property.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sharepointFolderUrl }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(payload?.message) ? payload.message.join(' ') : payload?.message;
        throw new Error(message || 'The SharePoint URL could not be saved.');
      }

      const refreshedResponse = await fetch(`${API_URL}/properties/${property.id}`);
      if (!refreshedResponse.ok) throw new Error('The saved property could not be refreshed.');
      const updatedProperty = await refreshedResponse.json() as HistoryProperty;
      onPropertyUpdated(updatedProperty);
      setSharePointUrlDraft(updatedProperty.sharepointFolderUrl ?? sharepointFolderUrl);
      setGeneralMessage('SharePoint URL saved. Commercial and Home are now updated.');
    } catch (cause) {
      setGeneralMessage((cause as Error).message);
    } finally {
      setSavingSharePointUrl(false);
    }
  }
  function startContactEditing() {
    if (!property) return;
    setContactForms(propertyToContactInformation(property));
    setEditingContacts(true);
    setContactsMessage('');
  }
  function addContact() {
    setContactForms((current) => [...current, {
      firstName: '', lastName: '', role: '', email: '', phone: '', isPrimary: current.length === 0,
    }]);
  }
  function updateContact(index: number, field: keyof ContactInformationForm, value: string | boolean) {
    setContactForms((current) => current.map((contact, contactIndex) => {
      if (field === 'isPrimary' && value === true) return { ...contact, isPrimary: contactIndex === index };
      return contactIndex === index ? { ...contact, [field]: value } as ContactInformationForm : contact;
    }));
  }
  function removeContact(index: number) {
    setContactForms((current) => {
      const removedPrimary = current[index]?.isPrimary;
      const remaining = current.filter((_, contactIndex) => contactIndex !== index);
      if (removedPrimary && remaining.length > 0) remaining[0] = { ...remaining[0], isPrimary: true };
      return remaining;
    });
  }
  function contactsAreValid() {
    const emails = contactForms.map((contact) => contact.email.trim().toLocaleLowerCase());
    return contactForms.length > 0 &&
      contactForms.some((contact) => contact.role === 'PROPERTY_MANAGER') &&
      contactForms.filter((contact) => contact.isPrimary).length === 1 &&
      contactForms.every((contact) => Boolean(contact.role) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) &&
      new Set(emails).size === emails.length;
  }
  async function saveContacts() {
    if (!property || savingContacts || !contactsAreValid()) return;

    try {
      setSavingContacts(true);
      setContactsMessage('');
      const response = await fetch(`${API_URL}/properties/${property.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contacts: contactForms.map((contact) => ({
            contactId: contact.contactId,
            firstName: contact.firstName.trim() || undefined,
            lastName: contact.lastName.trim() || undefined,
            role: contact.role,
            email: contact.email.trim(),
            phone: contact.phone.trim() || undefined,
            isPrimary: contact.isPrimary,
          })),
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(payload?.message) ? payload.message.join(' ') : payload?.message;
        throw new Error(message || 'The contacts could not be saved.');
      }
      const refreshedResponse = await fetch(`${API_URL}/properties/${property.id}`);
      if (!refreshedResponse.ok) throw new Error('The saved contacts could not be refreshed.');
      const updatedProperty = await refreshedResponse.json() as HistoryProperty;
      onPropertyUpdated(updatedProperty);
      setContactForms(propertyToContactInformation(updatedProperty));
      setEditingContacts(false);
      setContactsMessage('Contacts updated in Home and Commercial.');
    } catch (cause) {
      setContactsMessage((cause as Error).message);
    } finally {
      setSavingContacts(false);
    }
  }
  function startWaterBodyEditing() {
    if (!property) return;
    setWaterBodyForms(propertyToWaterBodyInformation(property));
    setEditingWaterBodies(true);
    setWaterBodiesMessage('');
  }
  function addWaterBody() {
    setWaterBodyForms((current) => [...current, { name: '', technicianName: '', type: 'SWIMMING_POOL', size: 'MEDIUM', gallons: '', active: true }]);
  }
  function updateWaterBody(index: number, field: keyof WaterBodyInformationForm, value: string | boolean) {
    setWaterBodyForms((current) => current.map((body, bodyIndex) => bodyIndex === index ? { ...body, [field]: value } as WaterBodyInformationForm : body));
  }
  function removeWaterBody(index: number) {
    setWaterBodyForms((current) => current.filter((_, bodyIndex) => bodyIndex !== index));
  }
  function waterBodiesAreValid() {
    return waterBodyForms.every((body) => {
      const gallonsValid = !body.gallons || (/^\d+$/.test(body.gallons) && Number(body.gallons) > 0);
      return Boolean(body.name.trim() && body.type && gallonsValid);
    });
  }
  async function saveWaterBodies() {
    if (!property || savingWaterBodies || !waterBodiesAreValid()) return;

    try {
      setSavingWaterBodies(true);
      setWaterBodiesMessage('');
      const response = await fetch(`${API_URL}/properties/${property.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          waterBodies: waterBodyForms.map((body) => ({
            name: body.name.trim(),
            technicianName: body.technicianName.trim() || undefined,
            type: body.type,
            size: body.type === 'SPA' ? undefined : body.size || undefined,
            gallons: body.gallons ? Number(body.gallons) : undefined,
            active: body.active,
          })),
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
        const message = Array.isArray(payload?.message) ? payload.message.join(' ') : payload?.message;
        throw new Error(message || 'The water bodies could not be saved.');
      }
      const refreshedResponse = await fetch(`${API_URL}/properties/${property.id}`);
      if (!refreshedResponse.ok) throw new Error('The saved water bodies could not be refreshed.');
      const updatedProperty = await refreshedResponse.json() as HistoryProperty;
      onPropertyUpdated(updatedProperty);
      setWaterBodyForms(propertyToWaterBodyInformation(updatedProperty));
      setEditingWaterBodies(false);
      setWaterBodiesMessage('Water bodies updated in Home and Commercial.');
    } catch (cause) {
      setWaterBodiesMessage((cause as Error).message);
    } finally {
      setSavingWaterBodies(false);
    }
  }
  function goToPage(next: number) {
    setPage(next);
    document.getElementById('history-directory-start')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function paginationControls(placement: 'top' | 'bottom' = 'bottom') {
    if (!propertyPage.total) return null;
    return <nav className={`history-pagination history-pagination-${placement}`} aria-label={placement === 'top' ? 'Property pagination' : 'Property pagination bottom'}>
      {placement === 'bottom' && <span>Showing {propertyPage.from}–{propertyPage.to} of {propertyPage.total} properties</span>}
      <label>Per page<select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); goToPage(1); }}>{[12, 24, 48].map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
      <div><button type="button" className="secondary-button" aria-label="Previous page" title="Previous page" disabled={propertyPage.page === 1} onClick={() => goToPage(propertyPage.page - 1)}><WorkspaceIcon name="chevron-left" /></button>
      <label>Page<select value={propertyPage.page} onChange={(event) => goToPage(Number(event.target.value))}>{Array.from({ length: propertyPage.pageCount }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select>of {propertyPage.pageCount}</label>
      <button type="button" className="secondary-button" aria-label="Next page" title="Next page" disabled={propertyPage.page === propertyPage.pageCount} onClick={() => goToPage(propertyPage.page + 1)}><WorkspaceIcon name="chevron-right" /></button></div>
    </nav>;
  }
  function stats(rows: PropertyHealthTicket[], propertyReports: PropertyReport[], propertyComplaints: PropertyComplaint[] = complaintHistory) {
    return <><div className="history-metrics"><article><span>Reports</span><strong>{propertyReports.length}</strong></article><article><span>Pending reports</span><strong>{propertyReports.filter((item) => item.status === 'PENDING').length}</strong></article><article><span>Health records</span><strong>{rows.length}</strong></article><article><span>Open complaints</span><strong>{propertyComplaints.length}</strong></article></div>{canEdit && property && <div className="history-lifecycle-actions"><span>Service status: <strong>{label(property.lifecycleStatus)}</strong></span><button type="button" className={property.lifecycleStatus === 'INACTIVE' ? 'primary-button' : 'secondary-button'} onClick={() => void toggleLifecycleStatus()} disabled={savingLifecycleStatus}>{savingLifecycleStatus ? 'Saving…' : property.lifecycleStatus === 'INACTIVE' ? 'Set as active' : 'Set as inactive'}</button></div>}</>;
  }
  function healthCard(ticket: PropertyHealthTicket) {
    const data = ticket.healthData || {};
    const inspection = ticketInspectionDate(ticket);
    const deadline = healthDate(data['Fecha Límite'] || '');
    const number = ticket.estimateNumber || data.Estimado || '';
    const comments = ticket.comments || [];
    return <article className="history-health-record" key={ticket.ticketNumber}>
      <div className="history-record-header"><div><span className="history-record-date">{healthHistoryDate(ticket) || 'Date not assigned'}</span><h3>{ticket.ticketNumber}</h3></div><span className={'health-status health-status-' + ticketStatus(ticket.status).toLowerCase().replace(' ', '-')}>{ticketStatus(ticket.status)}</span></div>
      <p className="history-record-subject">{ticket.subject}</p>
      <dl className="history-record-summary">{info('Inspection date', inspection)}{info('Reinspection deadline', deadline)}{info('Initial report status', englishHealthStatus(data.Estado))}{info('Final report status', englishHealthStatus(data['Estado Final']))}{number && <div className="history-estimate-number">{info('Estimate number', number)}</div>}{data['Estado Estimado'] && <div className="history-estimate-status">{info('Estimate status', englishHealthStatus(data['Estado Estimado']))}</div>}</dl>
      {data.Violaciones && <div className="history-violations"><strong>Violations</strong><p>{data.Violaciones}</p></div>}
      <details className="history-record-details"><summary>Inspection details and comments ({comments.length})</summary><dl className="history-record-summary">{info('Requires estimate', ticket.estimateStatus === 'REQUIRED' ? 'Yes' : 'No')}{checklistFields.filter(([field]) => data[field] && data[field] !== '[]').map(([field, title]) => info(title, checklist(data[field], field === 'Quimico')))}</dl><h4>Comment history</h4>{comments.length === 0 ? <p className="history-muted">No comments recorded.</p> : comments.map((comment) => <div className="history-comment" key={comment.id}><strong>{comment.author}</strong><time>{new Date(comment.createdAt).toLocaleString('en-US', { timeZone: 'America/Bogota' })}</time><p>{comment.body}</p></div>)}</details>
    </article>;
  }
  function reportCard(report: PropertyReport) {
    return <article className="history-health-record history-report-record" key={report.id}>
      <div className="history-record-header"><div><span className="history-record-date">{reportDate(report.occurredAt)}</span><h3>{report.type.name}</h3></div><span className={'history-report-status history-report-status-' + report.status.toLowerCase()}>{reportStatus(report.status)}</span></div>
      <p className="history-record-subject">{report.description}</p>
      <dl className="history-record-summary">{info('Importance', reportImportance(report.importance))}{info('Technician', report.technician.name)}{info('Supervisor', report.supervisor.name)}{info('Inspector', report.inspector?.name || 'Not applicable')}{info('Requires inspector', report.requiresInspector ? 'Yes' : 'No')}</dl>
      {report.resolution && <div className="history-report-resolution"><strong>Resolution</strong><p>{report.resolution}</p>{report.solvedByName && <small>Solved by {report.solvedByName}</small>}</div>}
      {report.attachments && report.attachments.length > 0 && <div className="history-report-files"><strong>Files</strong>{report.attachments.map((file) => <a key={file.id} href={file.sharepointWebUrl} target="_blank" rel="noreferrer">{file.fileName}</a>)}</div>}
    </article>;
  }
  function complaintCard(complaint: PropertyComplaint) {
    return <article className="history-health-record history-complaint-record" key={complaint.id}>
      <div className="history-record-header"><div><span className="history-record-date">{reportDate(complaint.createdAt, 'America/Bogota')}</span><h3>Complaint</h3></div><span className={'history-report-status history-complaint-status-' + complaint.status.toLowerCase()}>{complaint.status === 'IN_PROGRESS' ? 'In progress' : 'Open'}</span></div>
      <p className="history-record-subject">{complaint.complaint}</p>
      <dl className="history-record-summary">{info('Status', complaint.status === 'IN_PROGRESS' ? 'In progress' : 'Open')}{info('Requires estimate', complaint.requiresEstimate ? 'Yes' : 'No')}</dl>
    </article>;
  }
  function contactsPanel() {
    if (!property) return null;
    return <section className="history-panel"><div className="history-related-heading"><h2>Contacts</h2>{canEdit && !editingContacts && <button type="button" className="secondary-button" onClick={startContactEditing}>Edit</button>}</div>{contactsMessage && <div className="history-general-message" role="status">{contactsMessage}</div>}{editingContacts ? <div className="history-related-editor"><button type="button" className="history-add-related" onClick={addContact}>+ Add contact</button>{contactForms.map((contact, index) => <div className="history-related-card" key={contact.contactId || `new-contact-${index}`}><div className="history-related-card-heading"><strong>Contact {index + 1}</strong>{contactForms.length > 1 && <button type="button" onClick={() => removeContact(index)}>Remove</button>}</div><label><span>Role *</span><select value={contact.role} onChange={(event) => updateContact(index, 'role', event.target.value)}><option value="">Select role</option><option value="PROPERTY_MANAGER">Property Manager</option><option value="REGIONAL_MANAGER">Regional Manager</option><option value="MAINTENANCE_CHIEF">Maintenance Chief</option><option value="OTHER">Other</option></select></label><label><span>Email *</span><input type="email" value={contact.email} onChange={(event) => updateContact(index, 'email', event.target.value)} /></label><label><span>First name</span><input value={contact.firstName} onChange={(event) => updateContact(index, 'firstName', event.target.value)} /></label><label><span>Last name</span><input value={contact.lastName} onChange={(event) => updateContact(index, 'lastName', event.target.value)} /></label><label><span>Phone</span><input type="tel" value={contact.phone} onChange={(event) => updateContact(index, 'phone', event.target.value)} /></label><label className="history-related-check"><input type="radio" name="history-primary-contact" checked={contact.isPrimary} onChange={() => updateContact(index, 'isPrimary', true)} /><span>Primary contact</span></label></div>)}{contactForms.length === 0 && <span className="history-related-error">Add at least one contact.</span>}{!contactForms.some((contact) => contact.role === 'PROPERTY_MANAGER') && <span className="history-related-error">Add at least one Property Manager.</span>}{contactForms.filter((contact) => contact.isPrimary).length !== 1 && <span className="history-related-error">Select one primary contact.</span>}{new Set(contactForms.map((contact) => contact.email.trim().toLocaleLowerCase())).size !== contactForms.length && <span className="history-related-error">Contact email addresses cannot be repeated.</span>}<div className="history-related-actions"><button type="button" className="secondary-button" disabled={savingContacts} onClick={() => { setEditingContacts(false); setContactForms([]); setContactsMessage(''); }}>Cancel</button><button type="button" className="primary-button" disabled={savingContacts || !contactsAreValid()} onClick={saveContacts}>{savingContacts ? 'Saving…' : 'Save contacts'}</button></div></div> : <>{property.contacts.length === 0 && <p className="history-muted">No contacts registered.</p>}{property.contacts.map((relation) => <div className="history-contact" key={relation.id}><strong>{[relation.contact.firstName, relation.contact.lastName].filter(Boolean).join(' ') || 'Contact'}{relation.isPrimary ? ' · Primary' : ''}</strong><small>{label(relation.role)}</small><span>{relation.contact.email || 'Email not assigned'}</span><span>{relation.contact.phone || 'Phone not assigned'}</span></div>)}</>}</section>;
  }
  function waterBodiesPanel() {
    if (!property) return null;
    return <section className="history-panel"><div className="history-related-heading"><h2>Water bodies</h2>{canEdit && !editingWaterBodies && <button type="button" className="secondary-button" onClick={startWaterBodyEditing}>Edit</button>}</div>{waterBodiesMessage && <div className="history-general-message" role="status">{waterBodiesMessage}</div>}{editingWaterBodies ? <div className="history-related-editor"><button type="button" className="history-add-related" onClick={addWaterBody}>+ Add water body</button>{waterBodyForms.map((body, index) => <div className="history-related-card" key={`history-water-body-${index}`}><div className="history-related-card-heading"><strong>Water body {index + 1}</strong><button type="button" onClick={() => removeWaterBody(index)}>Remove</button></div><label><span>Type *</span><select value={body.type} onChange={(event) => updateWaterBody(index, 'type', event.target.value)}><option value="SWIMMING_POOL">Swimming Pool</option><option value="SPA">Spa</option><option value="COLD_PLUNGE">Cold Plunge</option><option value="KIDDIE_POOL">Kiddie Pool</option><option value="SPLASH_PAD">Splash Pad</option><option value="DECORATIVE_WATER_FEATURE">Decorative Water Feature</option><option value="OTHER">Other</option></select></label><label><span>Name or identifier *</span><input value={body.name} onChange={(event) => updateWaterBody(index, 'name', event.target.value)} /></label>{body.type !== 'SPA' && <label><span>Size (optional)</span><select value={body.size} onChange={(event) => updateWaterBody(index, 'size', event.target.value)}><option value="">Select size</option><option value="SMALL">Small</option><option value="MEDIUM">Medium</option><option value="LARGE">Large</option><option value="EXTRA_LARGE">Extra Large</option></select></label>}<label><span>Gallons</span><input type="number" min="1" step="1" value={body.gallons} onChange={(event) => updateWaterBody(index, 'gallons', event.target.value)} /></label><label className="history-related-check"><input type="checkbox" checked={body.active} onChange={(event) => updateWaterBody(index, 'active', event.target.checked)} /><span>Active</span></label>{body.gallons && (!/^\d+$/.test(body.gallons) || Number(body.gallons) <= 0) && <span className="history-related-error">Gallons must be a whole number greater than zero.</span>}</div>)}{waterBodyForms.length === 0 && <p className="history-muted">No water bodies. Save to leave this property without water bodies.</p>}<div className="history-related-actions"><button type="button" className="secondary-button" disabled={savingWaterBodies} onClick={() => { setEditingWaterBodies(false); setWaterBodyForms([]); setWaterBodiesMessage(''); }}>Cancel</button><button type="button" className="primary-button" disabled={savingWaterBodies || !waterBodiesAreValid()} onClick={saveWaterBodies}>{savingWaterBodies ? 'Saving…' : 'Save water bodies'}</button></div></div> : <>{property.waterBodies.length === 0 && <p className="history-muted">No water bodies registered.</p>}{property.waterBodies.map((body) => <div className="history-contact" key={body.id}><strong>{body.name}</strong><small>{label(body.type)} · {body.active ? 'Active' : 'Inactive'}</small><span>Size: {body.size ? label(body.size) : '—'} · Gallons: {body.gallons != null ? body.gallons.toLocaleString('en-US') : '—'}</span></div>)}</>}</section>;
  }
  return <div className={`page app-page property-history-page property-history-workspace${canEdit ? '' : ' history-read-only'}${onOpenHealth ? '' : ' history-no-health-navigation'}`}>{sidebar}
    <header className="area-page-header history-page-header">
      <div className="history-heading-copy">
        <span className="area-eyebrow">PROPERTY RECORDS</span>
        <h1><WorkspaceIcon name="layers" /><span>{property ? property.name : 'Property History'}</span></h1>
        <p className="history-header-description">{property ? 'One property. A shared history across your team.' : qualityArchived ? 'Complete record of properties, reports, health, complaints and chemicals.' : 'Complete record of properties, reports, health, complaints, quality and chemicals.'}</p>
      </div>
      <div className="history-header-actions">
        <label className="history-period-select"><WorkspaceIcon name="calendar" /><select className="history-chemical-month" aria-label="History period" value={selectedMonth === 'all' ? 'all' : 'month'} onChange={(event) => { setSelectedMonth(event.target.value === 'all' ? 'all' : specificMonth); setPage(1); }}><option value="all">All months</option><option value="month">Specific month</option></select></label>
        {selectedMonth !== 'all' && <input className="history-chemical-month" type="month" aria-label="History month" title="Filter all property records by month" value={selectedMonth} onChange={(event) => { if (event.target.value) { setSelectedMonth(event.target.value); setSpecificMonth(event.target.value); setPage(1); } }} />}
        {canEdit && <button className="primary-button history-new-property" onClick={onNewProperty}><WorkspaceIcon name="plus" />New property</button>}
        <button className="secondary-button history-refresh-button" onClick={() => setRefresh((value) => value + 1)}><WorkspaceIcon name="refresh" />Refresh history</button>
      </div>
    </header>
    {error && <div role="alert" className="history-error">{error} <button onClick={() => setRefresh((value) => value + 1)}>Retry</button></div>}
    {chemicalsError && <div className="history-error" role="alert">{chemicalsError}<button onClick={() => setRefresh((value) => value + 1)}>Retry chemicals</button></div>}
    {!property ? <>
      <section className="history-summary" aria-label="Property activity summary">
        <div className="history-summary-card">
          <div className="history-property-total">
            <span className="history-total-icon"><WorkspaceIcon name="properties" /></span>
            <div><strong>{displayed.length.toLocaleString('en-US')}</strong><span>{displayed.length === 1 ? 'Property' : 'Properties'}</span></div>
          </div>
          <ul className="history-linked-totals" aria-busy={loading}>
            <li><WorkspaceIcon name="link" /><span><strong>{loading ? '—' : totalReportsLinked.toLocaleString('en-US')}</strong> linked Reports</span></li>
            <li><WorkspaceIcon name="activity" /><span><strong>{loading ? '—' : totalLinked.toLocaleString('en-US')}</strong> linked Health records</span></li>
            <li><WorkspaceIcon name="warning" /><span><strong>{loading ? '—' : alertTotals.openComplaints.toLocaleString('en-US')}</strong> open complaints</span></li>
            {!qualityArchived && <li><WorkspaceIcon name="quality" /><span><strong>{loading ? '—' : alertTotals.qualityFindings.toLocaleString('en-US')}</strong> quality findings</span></li>}
          </ul>
        </div>
        <div className={`history-alert-filters${qualityArchived ? ' history-alert-filters-archived-quality' : ''}`} aria-label="Filter properties by notification">
          <button type="button" className={`history-alert-filter history-alert-filter-health${alertFilter === 'health' ? ' history-alert-filter-active' : ''}`} aria-pressed={alertFilter === 'health'} title={`Health Department — ${historyPeriodLabel}`} onClick={() => { setAlertFilter((current) => current === 'health' ? 'all' : 'health'); setPage(1); }}>
            <WorkspaceIcon name="health" /><strong>{loading ? '—' : alertTotals.healthRecords}</strong><small>Health</small>
          </button>
          <button type="button" className={`history-alert-filter history-alert-filter-reports${alertFilter === 'reports' ? ' history-alert-filter-active' : ''}`} aria-pressed={alertFilter === 'reports'} title={`Reports — ${historyPeriodLabel}`} onClick={() => { setAlertFilter((current) => current === 'reports' ? 'all' : 'reports'); setPage(1); }}>
            <WorkspaceIcon name="reports" /><strong>{loading ? '—' : alertTotals.pendingReports}</strong><small>Reports</small>
          </button>
          <button type="button" className={`history-alert-filter history-alert-filter-complaints${alertFilter === 'complaints' ? ' history-alert-filter-active' : ''}`} aria-pressed={alertFilter === 'complaints'} title={`Complaints — ${historyPeriodLabel}`} onClick={() => { setAlertFilter((current) => current === 'complaints' ? 'all' : 'complaints'); setPage(1); }}>
            <WorkspaceIcon name="complaints" /><strong>{loading ? '—' : alertTotals.openComplaints}</strong><small>Complaints</small>
          </button>
          {!qualityArchived && <button type="button" className={`history-alert-filter history-alert-filter-quality${alertFilter === 'quality' ? ' history-alert-filter-active' : ''}`} aria-pressed={alertFilter === 'quality'} title={`Quality findings — ${historyPeriodLabel}`} onClick={() => { setAlertFilter((current) => current === 'quality' ? 'all' : 'quality'); setPage(1); }}>
            <WorkspaceIcon name="quality" /><strong>{loading ? '—' : alertTotals.qualityFindings}</strong><small>Quality</small>
          </button>}
          <button type="button" className={`history-alert-filter history-alert-filter-chemicals${alertFilter === 'chemicals' ? ' history-alert-filter-active' : ''}`} aria-pressed={alertFilter === 'chemicals'} title={`Chlorine overconsumption — ${historyPeriodLabel}`} disabled={chemicalReportLoading || !!chemicalsError} onClick={() => { setAlertFilter((current) => current === 'chemicals' ? 'all' : 'chemicals'); setPage(1); }}>
            <WorkspaceIcon name="chemicals" /><strong>{chemicalReportLoading || chemicalsError ? '—' : chemicalAlertIndex.size}</strong><small>Chemicals</small>
          </button>
        </div>
      </section>
      {index.unmatched > 0 && !loading && <div className="history-link-notice"><WorkspaceIcon name="warning" /><p><strong>{index.unmatched} Health records</strong> need a matching Commercial property name. They are not assigned automatically to similar names.</p>{onOpenHealth && <button onClick={onOpenHealth}>Review Health tickets<WorkspaceIcon name="arrow-right" /></button>}</div>}
      {reportIndex.unmatched > 0 && !loading && <div className="history-link-notice"><WorkspaceIcon name="reports" /><p><strong>{reportIndex.unmatched} Reports</strong> need a unique matching property name and remain available in the main Reports table.</p>{onOpenReports && <button onClick={onOpenReports}>Review Reports<WorkspaceIcon name="arrow-right" /></button>}</div>}
      <div className="history-directory-heading" id="history-directory-start">
        <div className="history-directory-summary"><h2><WorkspaceIcon name="properties" />Properties</h2><span>{loading ? 'Loading property history…' : `Showing ${propertyPage.from}–${propertyPage.to} of ${propertyPage.total} properties`}</span></div>
        <div className="history-directory-tools">
          <SearchField wrapperClassName="history-search-field" aria-label="Search properties" placeholder="Search property, address…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          {paginationControls('top')}
        </div>
      </div>
      <div className="history-property-grid">{propertyPage.items.map((item) => {
        const records = index.byProperty.get(item.id) || [];
        const propertyReports = reportIndex.byProperty.get(item.id) || [];
        const { pendingReports, healthRecords, openComplaints, qualityFindings, chemicalOverages } = propertyAlerts.get(item.id) || { pendingReports: 0, healthRecords: 0, openComplaints: 0, qualityFindings: 0, chemicalOverages: 0 };
        return <button className={'history-property-card' + (item.lifecycleStatus === 'INACTIVE' ? ' history-property-card-inactive' : '')} key={item.id} onClick={() => select(item.id)}>
          {(pendingReports > 0 || healthRecords > 0 || openComplaints > 0 || (!qualityArchived && qualityFindings > 0) || chemicalOverages > 0) && <span className="history-property-notifications">
            {healthRecords > 0 && <span className="history-notification history-notification-health" title={`${healthRecords} Health Department record${healthRecords === 1 ? '' : 's'}`} aria-label={`${healthRecords} Health Department records`}>{healthRecords}</span>}
            {pendingReports > 0 && <span className="history-notification history-notification-reports" title={`${pendingReports} pending Report${pendingReports === 1 ? '' : 's'}`} aria-label={`${pendingReports} pending Reports`}>{pendingReports}</span>}
            {openComplaints > 0 && <span className="history-notification history-notification-complaints" title={`${openComplaints} open complaint${openComplaints === 1 ? '' : 's'}`} aria-label={`${openComplaints} open complaints`}>{openComplaints}</span>}
            {!qualityArchived && qualityFindings > 0 && <span className="history-notification history-notification-quality" title={`${qualityFindings} open quality finding${qualityFindings === 1 ? '' : 's'}`} aria-label={`${qualityFindings} open quality findings`}>{qualityFindings}</span>}
            {chemicalOverages > 0 && <span className="history-notification history-notification-chemicals" title={`Chlorine overconsumption in ${historyPeriodLabel}: ${chemicalOverages} alert(s)`} aria-label={`Chlorine overconsumption in ${historyPeriodLabel}`}>{chemicalOverages}</span>}
          </span>}
          <div className="history-property-card-top"><span className="history-property-avatar" aria-hidden="true">{item.name.slice(0, 2).toUpperCase()}</span><span className={`history-lifecycle history-lifecycle-${item.lifecycleStatus.toLowerCase()}`}>{label(item.lifecycleStatus)}</span></div><h2>{item.name}</h2><p>{[item.addressLine1, item.city, item.state].filter(Boolean).join(', ') || 'Address not assigned'}</p><small>{item.managementCompany?.name || 'Management company not assigned'}</small><div className="history-property-card-footer"><span>{loading ? 'Loading…' : `${propertyReports.length} Reports · ${records.length} Health · ${openComplaints} complaints`}</span><strong>View record →</strong></div>
        </button>;
      })}</div>{paginationControls()}{displayed.length === 0 && <p className="history-empty">{properties.length === 0 ? 'No Commercial properties registered yet.' : alertFilter === 'reports' ? 'No properties have pending reports in the selected period.' : alertFilter === 'health' ? 'No properties have open Health Department records in the selected period.' : alertFilter === 'complaints' ? 'No properties have open complaints in the selected period.' : alertFilter === 'chemicals' ? chemicalReportLoading ? 'Loading chemical alerts…' : chemicalsError ? 'Chemical alerts are unavailable.' : 'No properties have chlorine overconsumption for the selected period and search.' : 'No properties match your search.'}</p>}
    </> : <>
      <div className="history-property-navigation"><button className="history-back-button" onClick={() => setSelectedId(null)}>← All properties</button><label>Property<select value={property.id} onChange={(event) => select(event.target.value)}>{properties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
      <nav className="history-tabs" aria-label="Property sections">{tabs.filter(([key]) => !qualityArchived || key !== 'quality').map(([key, title]) => <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'history-tab-active' : ''} onClick={() => setTab(key)}>{title}{key === 'chemicals' && <span>{chemicalAlertIndex.get(property.id) || 0}</span>}{key === 'reports' && <span>{reportHistory.length}</span>}{key === 'health' && <span>{history.length}</span>}{key === 'quality' && <span>{qualityOpenFindings + qualityInProgressFindings}</span>}</button>)}</nav>

      {tab === 'chemicals' && (chemicalReportLoading ? <p>Loading chemical report…</p> : chemicalsError ? <p className="history-error">Chemical report unavailable. Retry loading or choose another month.</p> : <ChemicalOverconsumptionReport dashboard={chemicalDashboard} month={selectedMonth} propertyId={property.id} />)}
      {!qualityArchived && tab === 'quality' && <section className="history-panel history-quality-section"><div className="history-panel-heading"><div><h2>Quality inspections</h2><p className="history-muted">Readings, dosages and findings for this property's pool visits.</p></div></div>{loading ? <p>Loading Quality history...</p> : qualityHistory.length === 0 ? <p className="history-empty">No Quality inspections recorded for this property in the selected period.</p> : <div className="history-quality-visits">{qualityHistory.map((inspection) => <article className="history-quality-visit" key={inspection.id}><div className="history-quality-visit-heading"><div><span>{new Date(inspection.visitDate).toLocaleString('en-US', { timeZone: 'America/Bogota' })}</span><h3>{inspection.waterBody?.name || 'Pool not specified'}</h3><p>Technician: {inspection.technicianName}</p></div><strong>{inspection.findings.length} finding{inspection.findings.length === 1 ? '' : 's'}</strong></div><div className="history-quality-columns"><div><h4>Readings</h4><div className="history-quality-values">{Object.entries(inspection.readings || {}).filter(([, value]) => value).map(([key, value]) => <span key={key}><small>{key}</small><b>{value}</b></span>)}</div></div><div><h4>Dosages</h4><div className="history-quality-values">{Object.entries(inspection.dosages || {}).filter(([, value]) => value).map(([key, value]) => <span key={key}><small>{key}</small><b>{value}</b></span>)}</div></div></div>{inspection.notes && <p className="history-quality-notes">{inspection.notes}</p>}{inspection.findings.length > 0 && <div className="history-quality-findings"><h4>Findings</h4>{inspection.findings.map((finding, index) => <div className={'history-quality-finding history-quality-finding-' + finding.status.toLowerCase()} key={finding.id || `${inspection.id}-${index}`}><QualityFindingPhotos inspectionId={inspection.id} findingId={finding.id} revision={inspection.updatedAt || inspection.visitDate} onPreview={setPreviewQualityPhoto} /><div><strong>{finding.description}</strong><span>{finding.severity.charAt(0) + finding.severity.slice(1).toLowerCase()} · {finding.status === 'IN_PROGRESS' ? 'In progress' : finding.status.charAt(0) + finding.status.slice(1).toLowerCase()}{finding.requiresEstimate ? ' · Requires estimate' : ''}</span></div></div>)}</div>}</article>)}</div>}</section>}
      {tab === 'overview' && <>{stats(history, reportHistory)}<div className="history-overview-grid"><section className="history-panel"><h2>Property overview</h2><dl className="history-info-grid">{info('Management company', property.managementCompany?.name)}{info('Address', [property.addressLine1, property.city, property.state, property.zipCode].filter(Boolean).join(', '))}{info('Property type', label(property.propertyType))}{info('Service status', label(property.lifecycleStatus))}</dl><button className="history-text-button" onClick={() => setTab('general')}>View general information →</button></section><section className="history-panel"><h2>Next reinspection deadline</h2>{deadlines[0] ? <><span className={'history-deadline health-inspection-' + inspectionSignal(daysUntilInspection(deadlines[0].date, clock))}>{deadlines[0].date}<small>{daysUntilInspection(deadlines[0].date, clock) === 0 ? 'Today' : daysUntilInspection(deadlines[0].date, clock) + ' days remaining'}</small></span><p>{deadlines[0].ticket.ticketNumber}</p><button className="history-text-button" onClick={() => setTab('health')}>View Health history →</button></> : <p className="history-muted">No upcoming reinspection deadline assigned.</p>}</section></div><section className="history-panel"><div className="history-panel-heading"><h2>Latest Reports</h2><button className="history-text-button" onClick={() => setTab('reports')}>View all →</button></div>{loading ? <p>Loading Reports history…</p> : reportHistory.length === 0 ? <p className="history-muted">No Reports for this property in the selected period.</p> : <div className="history-timeline">{reportHistory.slice(0, 3).map(reportCard)}</div>}</section>{!qualityArchived && <section className="history-panel history-latest-quality"><div className="history-panel-heading"><div><h2>Latest Quality</h2><p className="history-muted">Recent readings, dosages and findings.</p></div><button className="history-text-button" onClick={() => setTab('quality')}>View all →</button></div>{loading ? <p>Loading Quality history...</p> : qualityHistory.length === 0 ? <p className="history-muted">No Quality inspections for this property in the selected period.</p> : <div className="history-timeline">{qualityHistory.slice(0, 3).map((inspection) => <article className="history-quality-latest-item" key={inspection.id}><div><span>{new Date(inspection.visitDate).toLocaleString('en-US', { timeZone: 'America/Bogota' })}</span><strong>{inspection.waterBody?.name || 'Pool not specified'}</strong><small>Technician: {inspection.technicianName} · {inspection.findings.length} finding{inspection.findings.length === 1 ? '' : 's'}</small></div><div className="history-quality-latest-status"><b>{inspection.findings.filter((finding) => finding.status === 'OPEN').length} Open</b><b>{inspection.findings.filter((finding) => finding.status === 'IN_PROGRESS').length} In progress</b></div></article>)}</div>}</section>}<section className="history-panel"><div className="history-panel-heading"><h2>Latest Health records</h2><button className="history-text-button" onClick={() => setTab('health')}>View all →</button></div>{loading ? <p>Loading Health history…</p> : history.length === 0 ? <p className="history-muted">No Health records for this property in the selected period.</p> : <div className="history-timeline">{history.slice(0, 3).map(healthCard)}</div>}</section></>}
      {tab === 'overview' && (chemicalAlertIndex.get(property.id) || 0) > 0 && <section className="history-panel"><div className="history-panel-heading"><h2><span className="history-chemical-dot" aria-hidden="true" />Chemicals · {historyPeriodLabel}</h2><button className="history-text-button" onClick={() => setTab('chemicals')}>View chemicals →</button></div><p>{chemicalAlertIndex.get(property.id)} chlorine alert(s) for the selected period.</p></section>}
      {tab === 'general' && <div className="history-overview-grid"><section className="history-panel"><div className="history-panel-heading history-general-heading"><div><h2>General information</h2><p className="history-muted">Changes made here or in Commercial update the same property record.</p></div>{!editingGeneral && <button type="button" className="secondary-button history-edit-information" onClick={startGeneralEditing}>Edit</button>}</div>{generalMessage && <div className="history-general-message" role="status">{generalMessage}</div>}{editingGeneral && generalForm ? <form className="history-general-form" onSubmit={saveGeneralInformation}><div className="history-general-form-grid history-general-service-grid"><label><span>Property name</span><input required value={generalForm.name} onChange={(event) => updateGeneralField('name', event.target.value)} /></label><label><span>Property code</span><input value={property.code || ''} disabled /></label><label><span>Management company</span><input value={generalForm.managementCompanyName} onChange={(event) => updateGeneralField('managementCompanyName', event.target.value)} /></label><label><span>Property type</span><select required value={generalForm.propertyType} onChange={(event) => updateGeneralField('propertyType', event.target.value)}><option value="">Select type</option><option value="COMMERCIAL">Commercial</option><option value="RESIDENTIAL">Residential</option></select></label><label><span>Segment</span><select required value={generalForm.segment} onChange={(event) => updateGeneralField('segment', event.target.value)}><option value="">Select segment</option><option value="MULTIFAMILY">Multifamily</option><option value="HOA">HOA</option><option value="HOTEL">Hotel</option><option value="SINGLE_FAMILY">Single Family</option></select></label><label><span>Service status</span><input value={label(property.lifecycleStatus)} disabled /></label><label className="history-service-date"><span>Service start date</span><input type="date" value={property.serviceStartDate?.slice(0, 10) || ''} disabled /></label>
          <label className="history-service-date"><span>Termination notice date</span><input type="date" value={generalForm.terminationNoticeDate} onChange={(event) => updateGeneralField('terminationNoticeDate', event.target.value)} /></label>
          <label className="history-service-date"><span>Last service date</span><input type="date" value={generalForm.lastServiceDate} onChange={(event) => updateGeneralField('lastServiceDate', event.target.value)} />
            {!generalForm.lastServiceDate && <small>Defaults to 30 days after notice when left blank.</small>}
          </label>
          {canViewMonthlyFee && <div className="history-general-fee-field"><span>Monthly Fee</span><PropertyMonthlyFee propertyId={property.id} canEdit={!savingGeneral} /></div>}
          <label><span>Address</span><input value={generalForm.addressLine1} onChange={(event) => updateGeneralField('addressLine1', event.target.value)} /></label><label><span>City</span><input value={generalForm.city} onChange={(event) => updateGeneralField('city', event.target.value)} /></label><label><span>County</span><input value={generalForm.county} onChange={(event) => updateGeneralField('county', event.target.value)} /></label><label><span>State</span><input maxLength={2} value={generalForm.state} onChange={(event) => updateGeneralField('state', event.target.value.toUpperCase())} /></label><label><span>ZIP code</span><input value={generalForm.zipCode} onChange={(event) => updateGeneralField('zipCode', event.target.value)} /></label><label className="history-general-form-wide"><span>Maintenance contact information</span><textarea rows={3} value={generalForm.maintenanceChiefInfo} onChange={(event) => updateGeneralField('maintenanceChiefInfo', event.target.value)} /></label></div><div className="history-general-actions"><button type="button" className="secondary-button" disabled={savingGeneral} onClick={() => { setEditingGeneral(false); setGeneralForm(null); setGeneralMessage(''); }}>Cancel</button><button type="submit" className="primary-button" disabled={savingGeneral || !generalForm.name.trim() || !generalForm.propertyType || !generalForm.segment}>{savingGeneral ? 'Saving…' : 'Save changes'}</button></div></form> : <dl className="history-info-grid history-general-service-grid">{info('Property name', property.name)}{info('Property code', property.code)}{info('Management company', property.managementCompany?.name)}{info('Property type', label(property.propertyType))}{info('Segment', label(property.segment))}{info('Service status', label(property.lifecycleStatus))}{info('Service start date', healthDate(property.serviceStartDate || ''), 'history-service-date')}{info('Termination notice date', healthDate(property.terminationNoticeDate || ''), 'history-service-date')}{canViewMonthlyFee && info('Monthly Fee', <PropertyMonthlyFee propertyId={property.id} canEdit />)}{info('Last service date', healthDate(property.lastServiceDate || ''), 'history-service-date')}{info('Address', property.addressLine1)}{info('City', property.city)}{info('County', property.county)}{info('State', property.state)}{info('ZIP code', property.zipCode)}{info('Maintenance contact information', property.maintenanceChiefInfo)}</dl>}<dl className="history-info-grid history-sharepoint-grid"><div className="history-info-item history-sharepoint-field"><dt>SharePoint folder</dt><dd>{property.sharepointFolderUrl ? <a href={property.sharepointFolderUrl} target="_blank" rel="noreferrer">Open SharePoint folder →</a> : <form className="history-sharepoint-actions" onSubmit={saveSharePointUrl}><div className="history-sharepoint-url-row"><input type="url" aria-label="SharePoint folder URL" placeholder="Paste the SharePoint folder URL" value={sharePointUrlDraft} onChange={(event) => setSharePointUrlDraft(event.target.value)} required /><button type="submit" className="secondary-button" disabled={savingSharePointUrl || !sharePointUrlDraft.trim()}>{savingSharePointUrl ? 'Saving…' : 'Save URL'}</button></div><span className="history-sharepoint-or">or</span><button type="button" className="history-create-sharepoint" onClick={createSharePointFolder} disabled={creatingSharePointFolder || savingSharePointUrl}>{creatingSharePointFolder ? 'Creating folder…' : 'Create SharePoint folder'}</button></form>}</dd></div></dl></section><div className="history-side-panels"><PropertyEstimateApprovers key={property.id} propertyId={property.id} contacts={property.contacts} source="HOME" canEdit={canEdit && property.lifecycleStatus !== 'INACTIVE'} className="history-panel" />{contactsPanel()}{waterBodiesPanel()}</div></div>}
      {tab === 'reports' && <section className="history-panel"><div className="history-panel-heading"><div><h2>Reports history</h2><p className="history-muted">Live records from Nathalia's Reports table, grouped with pending reports first.</p></div></div>{loading ? <p>Loading Reports history…</p> : reportHistory.length === 0 ? <p className="history-empty">No Reports for this property in the selected period.</p> : <div className="history-timeline">{reportHistory.map(reportCard)}</div>}</section>}
      {tab === 'health' && <section className="history-panel"><div className="history-panel-heading"><div><h2>Health Department history</h2><p className="history-muted">Live records from Health Department, including closed tickets and comment history.</p></div><button className="secondary-button" onClick={onOpenHealth}>Open Health Department</button></div>{loading ? <p>Loading Health history…</p> : history.length === 0 ? <p className="history-empty">No Health tickets for this property in the selected period.</p> : <div className="history-timeline">{history.map(healthCard)}</div>}</section>}
      {tab === 'complaints' && <section className="history-panel"><div className="history-panel-heading"><div><h2>Open complaints</h2><p className="history-muted">Only complaints with Open or In progress status are shown here.</p></div></div>{loading ? <p>Loading complaints history…</p> : complaintHistory.length === 0 ? <p className="history-empty">No open complaints for this property in the selected period.</p> : <div className="history-timeline">{complaintHistory.map(complaintCard)}</div>}</section>}
    </>}
    {!qualityArchived && previewQualityPhoto && <div className="history-quality-lightbox" role="dialog" aria-modal="true" aria-label="Finding photo preview" onClick={() => setPreviewQualityPhoto(null)}><button type="button" onClick={() => setPreviewQualityPhoto(null)} aria-label="Close photo">×</button><img src={previewQualityPhoto.data} alt={previewQualityPhoto.name || 'Finding'} /></div>}
  </div>;
}
