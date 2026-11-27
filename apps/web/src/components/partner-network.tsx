'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../lib/api-client';
import messages from '../messages/en.json';

type Network = {
  total: number;
  countsByTier: Record<string, number>;
  performance: { orderCount: number; completedCount: number; grossOrderValuePaise: number };
  items: {
    id: string;
    code: string;
    depth: number;
    tier: string;
    status: string;
    businessName: string;
    city: string;
    state: string;
  }[];
};
const copy = messages.partner.network;
const rupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

export function PartnerNetwork() {
  const [network, setNetwork] = useState<Network>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setNetwork(await apiGet<Network>('/v1/partner/network'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <main className="portal admin-page">
      <section className="card">
        <h1>{copy.title}</h1>
        <p className="muted">{copy.description}</p>
        {loading ? <p role="status">{copy.loading}</p> : null}
        {error ? (
          <p className="error" role="alert">
            {error}{' '}
            <button className="text-button" onClick={() => void refresh()}>
              {copy.retry}
            </button>
          </p>
        ) : null}
        {network ? (
          <>
            <section className="partner-summary-grid" aria-label="Network performance">
              <article className="card">
                <span>{copy.partnerCount}</span>
                <strong>{network.total}</strong>
              </article>
              <article className="card">
                <span>{copy.orders}</span>
                <strong>{network.performance.orderCount}</strong>
              </article>
              <article className="card">
                <span>{copy.completed}</span>
                <strong>{network.performance.completedCount}</strong>
              </article>
              <article className="card">
                <span>{copy.grossValue}</span>
                <strong>{rupees(network.performance.grossOrderValuePaise)}</strong>
              </article>
            </section>
            <p>
              {network.countsByTier.master_distributor ?? 0} {copy.masterCount} ·{' '}
              {network.countsByTier.distributor ?? 0} {copy.distributorCount} ·{' '}
              {network.countsByTier.retailer ?? 0} {copy.retailerCount}
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{copy.partnerColumn}</th>
                    <th>{copy.codeColumn}</th>
                    <th>{copy.tierColumn}</th>
                    <th>{copy.locationColumn}</th>
                    <th>{copy.statusColumn}</th>
                  </tr>
                </thead>
                <tbody>
                  {network.items.map((item) => (
                    <tr key={item.id}>
                      <td style={{ paddingLeft: `${item.depth * 20 + 12}px` }}>
                        {item.businessName}
                      </td>
                      <td>{item.code}</td>
                      <td>{item.tier.replaceAll('_', ' ')}</td>
                      <td>
                        {item.city}, {item.state}
                      </td>
                      <td>
                        <span className={`status-badge ${item.status}`}>
                          {item.status.replaceAll('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!network.items.length ? (
                    <tr>
                      <td colSpan={5}>{copy.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}
