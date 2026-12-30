import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from './api';
import { currentCommercialReportMonth } from './CommercialServiceReport';
import { PropertyEditTarget } from './PropertyEditTarget';
import './PropertyMonthlyFee.css';

type Fee = { month: string; amount: number };
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const period = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function PropertyMonthlyFee({ propertyId, canEdit }: { propertyId: string; canEdit: boolean }) {
  const [result, setResult] = useState<{ propertyId: string; fee?: Fee | null }>();
  const [month, setMonth] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<{ month: string; amount: number | null }>();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const url = `${API_URL}/properties/${encodeURIComponent(propertyId)}/monthly-fee`;

  useEffect(() => {
    let controller: AbortController | undefined;
    function load() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void apiFetch(url, { signal: request.signal })
        .then(async response => {
          if (!response.ok) throw new Error('Could not load the monthly fee.');
          const { fee } = await response.json() as { fee: Fee | null };
          if (!request.signal.aborted) setResult({ propertyId, fee });
        }).catch(() => {
          if (!request.signal.aborted) setResult({ propertyId });
        });
    }
    load();
    window.addEventListener('focus', load);
    return () => {
      controller?.abort();
      window.removeEventListener('focus', load);
    };
  }, [propertyId, url, refresh]);

  useEffect(() => {
    if (!month || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return;
    const request = new AbortController();
    void apiFetch(`${url}?${new URLSearchParams({ month })}`, { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load this month.');
        const { fee } = await response.json() as { fee: Fee | null };
        if (!request.signal.aborted) {
          setRecorded({ month, amount: fee?.amount ?? null });
          setAmount(fee ? fee.amount.toFixed(2) : '');
        }
      }).catch(() => {
        if (!request.signal.aborted) setError('Could not load the fee for this month.');
      });
    return () => request.abort();
  }, [month, url, refresh]);

  const fee = result?.propertyId === propertyId ? result.fee : undefined;
  const label = result?.propertyId !== propertyId ? 'Loading…'
    : fee === undefined ? 'Unavailable'
    : fee === null ? 'Not recorded'
    : `${currency.format(fee.amount)} · ${period.format(new Date(`${fee.month}-01T00:00:00Z`))}`;

  const amountNumber = Number(amount);
  const ready = Boolean(month && recorded?.month === month);
  const valid = ready && amount.trim() !== '' && Number.isFinite(amountNumber) && amountNumber >= 0 &&
    amountNumber <= 9_999_999_999.99 && /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount);

  function selectMonth(value: string | null) {
    setMonth(value);
    setRecorded(undefined);
    setAmount('');
    setError('');
  }

  async function save() {
    if (!canEdit || !valid || !recorded || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await apiFetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: recorded.month, amount: amountNumber, expectedAmount: recorded.amount }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
        if (response.status === 409) setRecorded(undefined);
        throw new Error(Array.isArray(body?.message) ? body.message.join(' ') : body?.message || 'Could not save the monthly fee.');
      }
      selectMonth(null);
      setRefresh(value => value + 1);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (month === null || !canEdit) {
    return <span className="property-monthly-fee">
      <PropertyEditTarget label="monthly fee" onEdit={canEdit && fee !== undefined
        ? () => selectMonth(fee?.month ?? currentCommercialReportMonth()) : undefined}>{label}</PropertyEditTarget>
    </span>;
  }

  return <div className="property-monthly-fee-editor" role="group" aria-label="Edit monthly fee"
    onKeyDown={event => {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        event.stopPropagation();
        selectMonth(null);
      }
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        void save();
      }
    }}>
    <label><span>Month</span><input type="month" lang="en-US" value={month} autoFocus disabled={saving}
      onChange={event => selectMonth(event.currentTarget.value)} /></label>
    <label><span>Monthly Fee (USD)</span><input type="number" min="0" max="9999999999.99" step="0.01" value={amount}
      onChange={event => setAmount(event.currentTarget.value)} disabled={!ready || saving} /></label>
    {month && !ready && !error && <small role="status">Loading fee…</small>}
    {error && <small role="alert">{error}</small>}
    <div className="property-monthly-fee-actions">
      <button type="button" className="secondary-button" disabled={saving} onClick={() => selectMonth(null)}>Cancel</button>
      {error && !ready && <button type="button" className="secondary-button" onClick={() => {
        setError('');
        setRefresh(value => value + 1);
      }}>Reload</button>}
      <button type="button" className="primary-button" disabled={!valid || saving} onClick={() => void save()}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  </div>;
}
