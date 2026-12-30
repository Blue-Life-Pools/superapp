import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from './api';
import { CommercialRevenueGoal } from './CommercialRevenueGoal';
import './CommercialServiceReport.css';

type ServiceMovement = {
  type: 'START' | 'END';
  propertyId: string;
  name: string;
  date: string;
  monthlyFee: number | null;
};
type Report = { month: string; movements: ServiceMovement[] };

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function currentCommercialReportMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
  }).formatToParts();
  return `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}`;
}

function summarize(movements: ServiceMovement[], type: ServiceMovement['type']) {
  return movements.reduce((totals, movement) => {
    if (movement.type !== type) return totals;
    totals.count += 1;
    if (movement.monthlyFee === null) totals.missing += 1;
    else totals.cents += Math.round(movement.monthlyFee * 100);
    return totals;
  }, { count: 0, missing: 0, cents: 0 });
}

function displayedIncome(totals: ReturnType<typeof summarize>) {
  if (totals.missing > 0 && totals.missing === totals.count) return 'No fees recorded';
  return money.format(totals.cents / 100) + (totals.missing > 0 ? ' (partial)' : '');
}

export function CommercialServiceReport({ month, onMonthChange, onOpenProperty }: {
  month: string; onMonthChange: (month: string) => void; onOpenProperty: (id: string) => void;
}) {
  const [report, setReport] = useState<Report | null>(null);
  const [failedMonth, setFailedMonth] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
    const controller = new AbortController();
    void apiFetch(`${API_URL}/properties/service-movements?${new URLSearchParams({ month })}`, {
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('Could not load the service report.');
      const data: Report = await response.json();
      if (!controller.signal.aborted) {
        setReport(data);
        setFailedMonth('');
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailedMonth(month);
    });
    return () => controller.abort();
  }, [month, attempt]);

  const selectedReport = report?.month === month && failedMonth !== month ? report : null;
  const movements = selectedReport?.movements ?? [];
  const entries = summarize(movements, 'START');
  const exits = summarize(movements, 'END');
  const netAccounts = entries.count - exits.count;
  const netIncome = entries.cents - exits.cents;
  const hasMissingFees = entries.missing + exits.missing > 0;
  const rows = [
    { label: 'Accounts added', value: entries.count },
    { label: 'Monthly revenue gained', value: displayedIncome(entries), tone: 'gain' },
    { label: 'Accounts lost', value: exits.count },
    { label: 'Monthly revenue lost', value: displayedIncome(exits), tone: 'loss' },
    { label: 'Net account change', value: netAccounts > 0 ? `+${netAccounts}` : netAccounts, net: true },
    { label: 'Net monthly revenue change', value: hasMissingFees ? 'Pending fees' : money.format(netIncome / 100), net: true,
      tone: hasMissingFees || netIncome === 0 ? undefined : netIncome > 0 ? 'gain' : 'loss' },
  ];

  return <section className="commercial-service-report" aria-labelledby="commercial-report-title">
    <div className="commercial-card commercial-report-card">
      <header className="commercial-report-heading">
        <div>
          <h2 id="commercial-report-title">Monthly Account Activity</h2>
          <p>Accounts are added on their service start date and removed on their last service date.</p>
        </div>
        <label className="commercial-report-month">Month
          <input lang="en-US" type="month" value={month} onChange={event => onMonthChange(event.currentTarget.value)} />
        </label>
      </header>
      {!month ? <p role="status">Select a month.</p> : failedMonth === month ? <div className="commercial-report-notice" role="alert">
        The report couldn't load. <button type="button" className="secondary-button" onClick={() => {
          setFailedMonth('');
          setReport(null);
          setAttempt(value => value + 1);
        }}>Retry</button>
      </div> : !selectedReport ? <p role="status">Loading report…</p> : <>
        <table className="commercial-report-summary">
          <caption>{monthFormat.format(new Date(`${month}-01T00:00:00Z`))} Summary</caption>
          <tbody>{rows.map(row => <tr key={row.label} data-net={row.net || undefined}>
            <th scope="row">{row.label}</th><td data-tone={row.tone}>{row.value}</td>
          </tr>)}</tbody>
        </table>
        <p className="commercial-report-source">Amounts are in USD and use the fees recorded in Chemicals for the selected month.</p>
        {hasMissingFees && <p className="commercial-report-notice">
          Monthly fees are missing for {entries.missing} new and {exits.missing} lost accounts.
        </p>}
      </>}
    </div>
    {selectedReport && <div className="commercial-card commercial-report-card">
      <h2>Account Details</h2>
      {!movements.length ? <p>No accounts were added or lost this month.</p> : <div className="commercial-report-detail">
        <table>
          <thead><tr><th scope="col">Property</th><th scope="col">Change</th><th scope="col">Date</th><th scope="col">Monthly Fee</th></tr></thead>
          <tbody>{[...movements].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
            .map(item => <tr key={`${item.propertyId}-${item.type}`}>
              <th scope="row"><button type="button" className="commercial-report-property" onClick={() => onOpenProperty(item.propertyId)}>{item.name}</button></th>
              <td><span className="commercial-report-movement" data-tone={item.type === 'START' ? 'gain' : 'loss'}>{item.type === 'START' ? 'Added' : 'Lost'}</span></td>
              <td><time dateTime={item.date}>{dateFormat.format(new Date(`${item.date}T00:00:00Z`))}</time></td>
              <td>{item.monthlyFee === null ? 'No fee recorded' : money.format(item.monthlyFee)}</td>
            </tr>)}</tbody>
        </table>
      </div>}
    </div>}
    <CommercialRevenueGoal />
  </section>;
}
