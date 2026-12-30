import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from './api';

type RevenueGoal = {
  year: number;
  goal: number;
  annualizedRecurringRevenue: number;
  convertedResurface: number;
  acceptedResurface: number;
  total: number;
  progressPercent: number;
  remaining: number;
  accountsWithoutFee: number;
  projectsWithoutAmount: number;
};

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const goalMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function CommercialRevenueGoal() {
  const [data, setData] = useState<RevenueGoal | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch(`${API_URL}/properties/commercial-revenue-goal`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load the revenue goal.');
        const result: RevenueGoal = await response.json();
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const rows = data ? [
    { label: 'Annualized Recurring Revenue', value: money.format(data.annualizedRecurringRevenue) },
    { label: 'Resurface Converted (Completed or Invoiced)', value: money.format(data.convertedResurface) },
    { label: 'Resurface Accepted, Not Yet Converted', value: money.format(data.acceptedResurface) },
    { label: 'Total to Date', value: money.format(data.total), style: 'total' },
    { label: `${data.year} Goal`, value: money.format(data.goal) },
    { label: 'Progress', value: `${data.progressPercent.toFixed(1)}%`, style: 'progress' },
    { label: 'Remaining to Goal', value: money.format(data.remaining), style: data.remaining > 0 ? 'remaining' : 'progress' },
  ] : [];

  return <section className="commercial-card commercial-report-card" aria-labelledby="commercial-revenue-goal-title">
    <h2 id="commercial-revenue-goal-title">{data ? `${data.year} Revenue Goal — ${goalMoney.format(data.goal)}` : 'Annual Revenue Goal'}</h2>
    <p>Annualized recurring revenue from new commercial accounts plus Resurface projects.</p>
    {failed ? <div className="commercial-report-notice" role="alert">
      The revenue goal couldn't load. <button type="button" className="secondary-button" onClick={() => {
        setFailed(false);
        setAttempt(value => value + 1);
      }}>Retry</button>
    </div> : !data ? <p role="status">Loading revenue goal…</p> : <>
      <table className="commercial-report-summary commercial-goal-table">
        <thead><tr><th scope="col">Revenue Component</th><th scope="col">Value (USD)</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.label} data-goal-row={row.style}>
          <th scope="row">{row.label}</th><td>{row.value}</td>
        </tr>)}</tbody>
      </table>
      <p className="commercial-report-source">Recurring revenue uses the latest monthly fee in {data.year} for each new active commercial account and multiplies it by 12.</p>
      {(data.accountsWithoutFee > 0 || data.projectsWithoutAmount > 0) && <p className="commercial-report-notice">
        Totals use recorded amounts. Missing values for {data.accountsWithoutFee} accounts and {data.projectsWithoutAmount} projects.
      </p>}
    </>}
  </section>;
}
