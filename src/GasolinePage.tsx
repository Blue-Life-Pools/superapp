import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { API_URL, apiFetch } from './api';
import { readWawaTransactions, summarizeFuel, type FuelData, type FuelPurchase, type FuelRoute } from './gasolineData';
import type { ChemicalProperty } from './gasolineChemicalCoverage';
import { GasolineMonthlyChart } from './GasolineMonthlyChart';
import { WorkspaceIcon } from './WorkspaceIcon';
import './GasolinePage.css';

const emptyFuelData: FuelData = { purchases: [], routes: {} };
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const quantities = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const readDate = (day: string) => new Date(day + 'T00:00:00Z');

type RoutePayload = FuelRoute & { first: string; last: string; driver: string };

function readLocalHistory(key: string): FuelData {
  try {
    if (localStorage.getItem(key + ':shared')) return emptyFuelData;
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as FuelData | null;
    return Array.isArray(data?.purchases) && data?.routes ? data : emptyFuelData;
  } catch {
    return emptyFuelData;
  }
}

function localRoutes(routes: FuelData['routes']): RoutePayload[] {
  return Object.entries(routes).flatMap(([key, route]) => {
    try {
      const [first, last, driver] = JSON.parse(key) as string[];
      return first && last && driver ? [{ first, last, driver, ...route }] : [];
    } catch {
      return [];
    }
  });
}

async function request<T>(path = '', options?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_URL}/gasoline${path}`, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const message = Array.isArray(data?.message) ? data.message.join(' ') : data?.message;
    throw new Error(typeof message === 'string' ? message : 'Could not load or save shared gasoline data.');
  }
  return data as T;
}

function loadChemicalProperties(month: string, signal: AbortSignal) {
  return request<ChemicalProperty[]>(`/chemical-properties?month=${encodeURIComponent(month)}`, { signal });
}

function loadArchivedProperties(month: string, signal: AbortSignal) {
  return request<{ name: string; address: string }[]>(`/archived-properties?month=${encodeURIComponent(month)}`, { signal });
}

export function GasolinePage({ sidebar, userId, canEdit }: { sidebar: ReactNode; userId: string; canEdit: boolean }) {
  const key = `bluelife-gasoline-v1:${userId}`;
  const [history, setHistory] = useState<FuelData>(emptyFuelData);
  const [localHistory, setLocalHistory] = useState(() => readLocalHistory(key));
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedDriver, setSelectedDriver] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    void request<FuelData>('', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setHistory(data); })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loadAttempt]);
  const months = useMemo(() => [...new Set(history.purchases.map(purchase => purchase.date.slice(0, 7)))].sort().reverse(), [history.purchases]);
  const month = months.includes(selectedMonth) ? selectedMonth : months[0] ?? '';
  const summary = useMemo(() => summarizeFuel(history.purchases, month), [history.purchases, month]);
  const drivers = [...summary.drivers].sort((first, second) =>
    second.gallons - first.gallons || first.name.localeCompare(second.name),
  );
  const driver = drivers.find((entry) => entry.key === selectedDriver) ?? drivers[0];
  const driverPurchases = [...(driver?.purchases ?? [])].sort((a, b) => b.date.localeCompare(a.date));

  async function importHistory(purchases: FuelPurchase[], routes?: RoutePayload[]) {
    const result = await request<{ newPurchases: number; newRoutes: number }>('/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purchases, routes }),
    });
    setSelectedMonth(purchases.reduce((last, purchase) => purchase.date > last ? purchase.date : last, '').slice(0, 7));
    setSelectedDriver(null);
    setLoading(true);
    setLoadAttempt(attempt => attempt + 1);
    return result;
  }

  async function importWorkbook(file: File) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const purchases = await readWawaTransactions(file);
      const { newPurchases } = await importHistory(purchases);
      setMessage(`Report shared with the team. ${newPurchases} new ${newPurchases === 1 ? 'transaction' : 'transactions'}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not import the Wawa report.');
    } finally {
      setBusy(false);
    }
  }

  async function shareLocalHistory() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { newPurchases, newRoutes } = await importHistory(localHistory.purchases, localRoutes(localHistory.routes));
      setLocalHistory(emptyFuelData);
      try {
        localStorage.setItem(key + ':shared', '1');
      } catch {
        // The shared import has already succeeded.
      }
      setMessage(`Browser data shared. ${newPurchases} new transactions and ${newRoutes} new route records.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not share the browser data.');
    } finally {
      setBusy(false);
    }
  }

  const archive = history.archivedPropertyCounts;
  const hasArchive = Object.keys(archive ?? {}).length > 0;
  const monthlyChart = (month || hasArchive) && <GasolineMonthlyChart purchases={history.purchases} months={months}
    archive={archive} activeTechnicians={history.activeTechnicians} loadChemicalProperties={loadChemicalProperties} loadArchivedProperties={loadArchivedProperties} />;

  return <div className="page app-page gasoline-page">
    {sidebar}
    <main className="gasoline-content" aria-labelledby="gasoline-title">
      <header className="area-page-header gasoline-header">
        <div><span className="area-eyebrow">FLEET OPERATIONS</span><h1 id="gasoline-title">Gasoline</h1><p>Review monthly Wawa fuel purchases and compare technicians across service routes.</p></div>
        {canEdit && <><button type="button" className="gasoline-upload" disabled={busy || loading || loadFailed} onClick={() => upload.current?.click()}><WorkspaceIcon name="upload" />Import Wawa Excel</button>
        <input ref={upload} type="file" hidden accept=".xlsx" aria-label="Wawa Transactions Excel" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void importWorkbook(file);
        }} /></>}
      </header>
      <p className="gasoline-storage">Fuel history is shared with authorized CRM users.</p>
      {canEdit && localHistory.purchases.length > 0 && <div className="gasoline-message is-review">
        <span>Found {localHistory.purchases.length} transactions saved in this browser from before shared history.</span>
        <button type="button" className="gasoline-link" disabled={loading || busy || loadFailed} onClick={() => void shareLocalHistory()}>Share previous browser data</button>
      </div>}
      {error && <p className="gasoline-message is-error" role="alert">{error}</p>}
      {message && <p className="gasoline-message" role="status">{message}</p>}
      {loadFailed && <div className="gasoline-message is-error" role="alert"><span>Could not load shared fuel history.</span><button type="button" className="gasoline-link" onClick={() => setLoadAttempt(attempt => attempt + 1)}>Retry</button></div>}
      {loading ? <p role="status">Loading shared fuel history…</p> : !month && !loadFailed ? <>
        {monthlyChart}
        <section className="gasoline-panel gasoline-empty"><h2>No fuel transactions yet</h2>{canEdit && <p>Import the Wawa Transactions Excel to see spending, gallons and purchases by driver.</p>}</section>
      </> : month && <>
        <div className="gasoline-toolbar">
          <label>Purchase month<select value={month} onChange={event => {
            setSelectedMonth(event.currentTarget.value);
            setSelectedDriver(null);
          }}>{months.map(item => <option key={item} value={item}>{monthName.format(readDate(item + '-01'))}</option>)}</select></label>
          <p>Purchase dates in report · {dayName.format(readDate(summary.first))}–{dayName.format(readDate(summary.last))}</p>
        </div>
        <div className="gasoline-metrics" aria-label="Fuel totals">
          <div><WorkspaceIcon name="coins" /><p>Fuel spending<strong>{dollars.format(summary.spent / 100)}</strong></p></div>
          <div><WorkspaceIcon name="drop" /><p>Gallons purchased<strong>{quantities.format(summary.gallons)}</strong></p></div>
          <div><WorkspaceIcon name="gasoline" /><p>Fill-ups<strong>{summary.charges}</strong></p></div>
        </div>
        {monthlyChart}
        {driver && <section className="gasoline-panel" aria-labelledby="gasoline-fill-ups">
          <div className="gasoline-section-header">
            <h2 id="gasoline-fill-ups">Fuel transactions</h2>
            <label>Driver<select value={driver.key} onChange={(event) => setSelectedDriver(event.currentTarget.value)}>
              {drivers.map((entry) => <option key={entry.key} value={entry.key}>{entry.name}</option>)}
            </select></label>
          </div>
          <div className="gasoline-table-wrap">
            <table className="gasoline-table gasoline-purchases"><thead><tr><th scope="col">Date</th><th scope="col">City</th><th scope="col">Product</th><th scope="col">Gallons</th><th scope="col">Spending</th></tr></thead>
              <tbody>{driverPurchases.map(purchase => <tr key={purchase.id}><td>{dayName.format(readDate(purchase.date))}</td><td>{purchase.city || '—'}</td><td>{purchase.product || '—'}</td><td>{quantities.format(purchase.gallons)}</td><td>{dollars.format(purchase.cents / 100)}</td></tr>)}</tbody>
              <tfoot><tr>
                <th scope="row" colSpan={3}>Monthly total · {driver.charges} {driver.charges === 1 ? 'fill-up' : 'fill-ups'}</th>
                <td>{quantities.format(driver.gallons)}</td>
                <td>{dollars.format(driver.cents / 100)}</td>
              </tr></tfoot>
            </table>
          </div>
        </section>}
        {summary.largestDistance >= 1000 && <p className="gasoline-message is-review"><WorkspaceIcon name="warning" />Verify odometer readings before comparing mileage. The report includes a reading of {quantities.format(summary.largestDistance)} miles between fill-ups.</p>}
      </>}
    </main>
  </div>;
}
