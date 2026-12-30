import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from './api';

type Fee = { month: string; amount: number };
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const period = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function PropertyMonthlyFee({ propertyId, readOnlyInput = false }: { propertyId: string; readOnlyInput?: boolean }) {
  const [result, setResult] = useState<{ propertyId: string; fee?: Fee | null }>();

  useEffect(() => {
    let controller: AbortController | undefined;
    function load() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void apiFetch(`${API_URL}/properties/${encodeURIComponent(propertyId)}/monthly-fee`, { signal: request.signal })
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
  }, [propertyId]);

  const fee = result?.fee;
  const label = result?.propertyId !== propertyId ? 'Loading…'
    : fee === undefined ? 'Unavailable'
    : fee === null ? 'Not recorded'
    : `${currency.format(fee.amount)} · ${period.format(new Date(`${fee.month}-01T00:00:00Z`))}`;

  return readOnlyInput ? <input value={label} readOnly title="Source: Chemicals Monthly Fees" /> : <span title="Source: Chemicals Monthly Fees">{label}</span>;
}
