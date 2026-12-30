import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from './api';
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
const monthFormat = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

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
  if (totals.missing > 0 && totals.missing === totals.count) return 'Sin tarifas';
  return money.format(totals.cents / 100) + (totals.missing > 0 ? ' (parcial)' : '');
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
    { label: 'Cuentas que ingresaron (altas)', value: entries.count },
    { label: 'Ingreso mensual que entró', value: displayedIncome(entries), tone: 'gain' },
    { label: 'Cuentas retiradas (bajas)', value: exits.count },
    { label: 'Ingreso mensual que se fue', value: displayedIncome(exits), tone: 'loss' },
    { label: 'Diferencia neta de cuentas', value: netAccounts > 0 ? `+${netAccounts}` : netAccounts, net: true },
    { label: 'Diferencia neta de ingreso mensual', value: hasMissingFees ? 'Pendiente' : money.format(netIncome / 100), net: true,
      tone: hasMissingFees || netIncome === 0 ? undefined : netIncome > 0 ? 'gain' : 'loss' },
  ];

  return <section className="commercial-service-report" aria-labelledby="commercial-report-title">
    <div className="commercial-card commercial-report-card">
      <header className="commercial-report-heading">
        <div>
          <h2 id="commercial-report-title">Flujo mensual de cuentas</h2>
          <p>Las altas usan la fecha de inicio y las bajas, la fecha del último servicio.</p>
        </div>
        <label className="commercial-report-month">Mes
          <input type="month" value={month} onChange={event => onMonthChange(event.currentTarget.value)} />
        </label>
      </header>
      {!month ? <p role="status">Selecciona un mes.</p> : failedMonth === month ? <div className="commercial-report-notice" role="alert">
        No se pudo cargar el informe. <button type="button" className="secondary-button" onClick={() => {
          setFailedMonth('');
          setReport(null);
          setAttempt(value => value + 1);
        }}>Reintentar</button>
      </div> : !selectedReport ? <p role="status">Cargando informe…</p> : <>
        <table className="commercial-report-summary">
          <caption>Resumen de {monthFormat.format(new Date(`${month}-01T00:00:00Z`))}</caption>
          <tbody>{rows.map(row => <tr key={row.label} data-net={row.net || undefined}>
            <th scope="row">{row.label}</th><td data-tone={row.tone}>{row.value}</td>
          </tr>)}</tbody>
        </table>
        <p className="commercial-report-source">Importes en USD según la tarifa mensual registrada en Chemicals para el mes elegido.</p>
        {hasMissingFees && <p className="commercial-report-notice">
          Tarifas pendientes de registrar para {entries.missing} altas y {exits.missing} bajas.
        </p>}
      </>}
    </div>
    {selectedReport && <div className="commercial-card commercial-report-card">
      <h2>Detalle de movimientos</h2>
      {!movements.length ? <p>No hay altas ni bajas registradas en este mes.</p> : <div className="commercial-report-detail">
        <table>
          <thead><tr><th scope="col">Propiedad</th><th scope="col">Movimiento</th><th scope="col">Fecha</th><th scope="col">Tarifa mensual</th></tr></thead>
          <tbody>{[...movements].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
            .map(item => <tr key={`${item.propertyId}-${item.type}`}>
              <th scope="row"><button type="button" className="commercial-report-property" onClick={() => onOpenProperty(item.propertyId)}>{item.name}</button></th>
              <td><span className="commercial-report-movement" data-tone={item.type === 'START' ? 'gain' : 'loss'}>{item.type === 'START' ? 'Alta' : 'Baja'}</span></td>
              <td><time dateTime={item.date}>{dateFormat.format(new Date(`${item.date}T00:00:00Z`))}</time></td>
              <td>{item.monthlyFee === null ? 'Sin tarifa' : money.format(item.monthlyFee)}</td>
            </tr>)}</tbody>
        </table>
      </div>}
    </div>}
  </section>;
}
